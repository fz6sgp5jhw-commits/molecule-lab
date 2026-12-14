// Episode builder: ONE reaction, any SN1 / SN2 / E1 / E2 case the engine covers, as a list of 3D frames (the JSON the episode player draws).
// A plain ES module that runs in the browser (inside a Web Worker) and in Node:
//
//   import { buildEpisode, Unsupported } from './episode-core.js';
//   const episode = await buildEpisode(OCL, { rules, cat, additions, texts }, 'CC(C)C(C)C(C)O', 'H2SO4', { heat: true });
//
// OCL is the loaded OpenChemLib (resources already registered). data = the parsed data/rules.json, data/reagents.json (as cat),
// data/additions.json and data/mech-text.json (as texts). opts = { solvent, heat, product: 'major' | index | { pw, via, idcode }, before: [steps], picks (which product each earlier step passes on), site, id, title, onProgress(text) }.
// Everything here is read-only on the engine; this file only adds WHERE each atom is in each frame.
//
// What comes from the engine:
//   predict() / stepOptions()          which pathway wins and which product is chosen
//   analyse / cationPathways / alkenesFrom / alkeneProducts / buildProduct   replayed to get the atom map (substrate atom -> product atom)
//   TEMPLATES + PRELUDES, frameApplies, resolveFrame   the frames the 2D viewer shows, with their bonds, charges, arrows, hill stops
//   mech-text.json                     the long text of each frame
//   density()                          electron-rich / poor level of every atom in every frame
//   conformers() / antiConformers()    MMFF 3D shapes (explicit H); the anti conformer for open-chain E2
// The roles (which atom is C-alpha, the leaving group, the beta-H ...) and tokens are chosen the way reactions-ui.js mechOptions() chooses them.
// Rules, not per-reaction tuning:
//   * two end shapes: the substrate conformer S and the product conformer P (atom-mapped, Kabsch-aligned on atoms that stay put)
//   * every frame blends S -> P by how far the reaction has gone, read from the engine frame (bond words, arrows, pull, moved)
//   * extra pieces (acid, nucleophile, base, leaving group, shifting group) are placed by simple rules from the engine's frame
// Not re-entrant: the OCL / data of the running call sit in module variables (one build at a time per worker or process).

import { predict, stepOptions, runSequence } from './predict.js';
import { toSteps } from './worksheet.js';
import { analyse, cationPathways, alkenesFrom, alkeneProducts, buildProduct } from './reactivity.js';
import { conformers } from './faces.js';
import { dihedral, antiConformers, cis2D } from './anti.js';
import { density } from './density.js';
import { nameMolecule } from './namer.js';
import { TEMPLATES, PRELUDES } from './mech-templates.js';
import { frameApplies, resolveFrame } from './mech-view.js';

// set at the start of each buildEpisode call
let OCL = null, M = null, data = null, texts = null, onProgress = null;

// thrown when the engine itself has nothing to animate (so a case is "unsupported", not "failed")
export class Unsupported extends Error {}

// ---------------------------------------------------------------- vector toolbox
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const dist = (a, b) => len(sub(a, b));
const rad = (d) => (d * Math.PI) / 180;
const reject = (v, axis) => sub(v, mul(axis, dot(v, axis)));
const sum = (list) => list.reduce(add, [0, 0, 0]);
const centroid = (list) => mul(sum(list), 1 / list.length);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function rotate(p, origin, axis, angle){ // Rodrigues
  const v = sub(p, origin), c = Math.cos(angle), s = Math.sin(angle);
  return add(origin, add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c))));
}
function anyPerp(u){ return unit(cross(u, Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])); }
// rotation that turns unit vector a onto unit vector b: returns a function on points around `origin`
function turnOnto(a, b){
  const ax = cross(a, b), s = len(ax), c = dot(a, b);
  const axis = s < 1e-9 ? anyPerp(a) : unit(ax);
  const ang = s < 1e-9 && c > 0 ? 0 : Math.atan2(s, c);
  return (p, origin) => rotate(p, origin, axis, ang);
}

// Kabsch (Horn quaternion): the move that best carries `from` onto `to`
export function kabsch(from, to){
  const n = from.length, cf = centroid(from), ct = centroid(to);
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let k = 0; k < n; k++){
    const a = sub(from[k], cf), b = sub(to[k], ct);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += a[i] * b[j];
  }
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = S;
  const [w, x, y, z] = topEigenvector([
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ]);
  const R = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  return (p) => add(ct, R.map((row) => dot(row, sub(p, cf))));
}
function topEigenvector(A){ // symmetric 4x4, Jacobi sweeps
  const n = 4, a = A.map((r) => r.slice());
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++){
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++){
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++){ const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++){ const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++){ const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  let best = 0;
  for (let i = 1; i < n; i++) if (a[i][i] > a[best][best]) best = i;
  return V.map((row) => row[best]);
}
function permutations(list){
  if (list.length <= 1) return [list];
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]));
}
// every way to choose `k` items from list, in order of choice (small lists only)
function arrangements(list, k){
  if (k === 0) return [[]];
  return list.flatMap((x, i) => arrangements([...list.slice(0, i), ...list.slice(i + 1)], k - 1).map((r) => [x, ...r]));
}

// ---------------------------------------------------------------- molecule helpers
const posOf = (m, a) => [m.getAtomX(a), m.getAtomY(a), m.getAtomZ(a)];
function neighbours(m, a){ const out = []; for (let i = 0; i < m.getAllConnAtoms(a); i++) out.push(m.getConnAtom(a, i)); return out; }
const hydrogensOn = (m, a) => neighbours(m, a).filter((n) => m.getAtomicNo(n) === 1);
function bondsOf(m){ const out = []; for (let b = 0; b < m.getAllBonds(); b++) out.push({ a: m.getBondAtom(0, b), b: m.getBondAtom(1, b), order: m.getBondOrder(b) }); return out; }
// graph distance from the atoms in `starts` (all atoms of m)
function graphDistance(m, starts){
  const d = new Map(starts.map((s) => [s, 0])), queue = [...starts];
  while (queue.length){ const x = queue.shift(); for (const y of neighbours(m, x)) if (!d.has(y)){ d.set(y, d.get(x) + 1); queue.push(y); } }
  return d;
}
function branch(m, start, block){ // atoms hanging off `start` without crossing `block`
  const seen = new Set([start]), stack = [start];
  while (stack.length){ const x = stack.pop(); for (const y of neighbours(m, x)) if (!seen.has(y) && !block.has(y)){ seen.add(y); stack.push(y); } }
  return seen;
}
const RADIUS = { H: 0.31, C: 0.76, N: 0.71, O: 0.66, F: 0.57, S: 1.05, P: 1.07, Cl: 1.02, Br: 1.2, I: 1.39 };
const bondLength = (e1, e2) => (RADIUS[e1] ?? 0.9) + (RADIUS[e2] ?? 0.9);

// a small molecule's 3D shape as a rigid "body" { el[], p[] (relative), bonds[] }; single atoms and diatomics by hand
function restBody(smiles){
  const mol = M.fromSmiles(smiles);
  const heavy = mol.getAtoms();
  const cs = heavy > 1 || mol.getAllHydrogens(0) === 0 && heavy === 1 && false ? conformers(OCL, mol, 3) : [];
  if (cs.length){
    const c = cs[0].mol;
    const n = c.getAllAtoms();
    return { el: Array.from({ length: n }, (_, i) => c.getAtomLabel(i)), p: Array.from({ length: n }, (_, i) => posOf(c, i)), bonds: bondsOf(c), charge: Array.from({ length: n }, (_, i) => (i < heavy ? mol.getAtomCharge(i) : 0)) };
  }
  if (heavy === 1){
    // one heavy atom: put its hydrogens where VSEPR wants them (water 104.5 deg; HX linear)
    const el = mol.getAtomLabel(0), nH = mol.getAllHydrogens(0);
    const hl = { F: 0.92, Cl: 1.27, Br: 1.41, I: 1.61, O: 0.96, N: 1.01, S: 1.34 }[el] || 1.1;
    const el2 = ['H', ...Array(0)];
    void el2;
    const p = [[0, 0, 0]], names = [el], bonds = [];
    const dirs = nH === 1 ? [[1, 0, 0]] : nH === 2 ? [[Math.cos(rad(52.25)), Math.sin(rad(52.25)), 0], [Math.cos(rad(52.25)), -Math.sin(rad(52.25)), 0]] : [];
    dirs.forEach((d, i) => { p.push(mul(d, hl)); names.push('H'); bonds.push({ a: 0, b: i + 1, order: 1 }); });
    return { el: names, p, bonds, charge: names.map(() => 0) };
  }
  // chain of heavy atoms without a conformer (azide): straight line
  const names = [], p = [], bonds = [];
  for (let i = 0; i < heavy; i++){ names.push(mol.getAtomLabel(i)); p.push([1.2 * i, 0, 0]); }
  const charges = names.map((_, i) => mol.getAtomCharge(i));
  for (let b = 0; b < mol.getBonds(); b++) bonds.push({ a: mol.getBondAtom(0, b), b: mol.getBondAtom(1, b), order: mol.getBondOrder(b) });
  return { el: names, p, bonds, charge: charges };
}

// ---------------------------------------------------------------- tables copied from reactions-ui.js (mechOptions) and mech-view.js
const CLS_TEXT = { methyl: 'methyl', 1: '1°', 2: '2°', 3: '3°', vinyl: 'vinyl', aryl: 'aryl' };
const PRELUDE_OF = { HX: 'protonate', acid: 'protonate', PBr3: 'pbr3', SOCl2: 'socl2' };
const ACTIVATED = { // how the activated leaving group is drawn (reactions-ui.js)
  protonate: { label: 'OH₂', LG: 'OH₂⁺', LGion: 'H₂O (neutral water)', bound: '+', free: '' },
  pbr3: { label: 'O(H)PBr₂', LG: 'O(H)PBr₂⁺', LGion: 'HOPBr₂ (neutral)', bound: '+', free: '' },
  socl2: { label: 'OS(O)Cl', LG: 'OS(O)Cl', LGion: '⁻OS(O)Cl (it falls apart into SO₂ + Cl⁻)', bound: '', free: '−' },
};
const O_ACT = { H: 0.98, P: 1.65, S: 1.6 }; // O-to-activating-atom bond length
const LG_ION = { OTs: 'TsO⁻', OMs: 'MsO⁻', OSO2R: 'a sulfonate anion' };
const SOLVENT_SMILES = { H2O: 'O', MeOH: 'CO', EtOH: 'CCO', tBuOH: 'CC(C)(C)O' }; // solvents that can act as the E1 base
const HILLS = { // mech-view.js HILLS: schematic energy profiles
  1: { d: 'M8,74 C55,74 70,16 100,16 C130,16 145,74 192,74', stops: { start: 8, up1: 62, ts1: 100, end: 192, 0: 8, 0.25: 62, 0.5: 100, 1: 192 } }, // numbers: the SN2 template counts along the curve
  2: { d: 'M8,74 C30,74 40,18 60,18 C78,18 84,46 100,46 C116,46 122,22 140,22 C160,22 170,78 192,78', stops: { start: 8, up1: 40, ts1: 60, cation: 100, shiftTs: 100, cation2: 100, up2: 122, ts2: 140, end: 192 } },
  3: { d: 'M8,74 C28,74 36,16 50,16 C64,16 70,48 82,48 C90,48 94,38 100,38 C106,38 110,58 118,58 C130,58 136,26 150,26 C166,26 174,80 192,80', stops: { start: 8, up1: 34, ts1: 50, cation: 82, shiftTs: 100, cation2: 118, up2: 136, ts2: 150, end: 192 } },
};
// short captions (at most 6 words) for every frame text of the SN/E templates
const CAPTION = {
  pro_meet: 'Acid meets the alcohol', pro_attack: 'Oxygen grabs the proton', pro_done: 'Water is now ready to leave',
  cat_meet: 'Leaving group goes first', cat_meet_act: 'Water leaves on its own', cat_ionise: 'Slow step: bond breaks',
  cat_ts1: 'Transition state: bond half broken', cat_cation: 'A flat carbocation forms', allyl_resonance: 'Charge shared by two carbons',
  shift_h: 'A hydride jumps next door', shift_h_done: 'Now a more stable cation',
  shift_alkyl: 'A methyl group jumps over', shift_alkyl_done: 'Now a more stable cation',
  shift_ring: 'A ring bond swings over', shift_ring_done: 'Ring grows, cation is better',
  sn1_meet_nu: 'Nucleophile meets the cation', sn1_meet_ion: 'Ion meets the cation', sn1_attack: 'Lone pair attacks the flat C⁺',
  sn1_ts2: 'Transition state: bond forming', sn1_product: 'New bond is made', sn1_oxonium: 'An oxonium ion forms',
  sn1_deprotonate: 'A proton leaves', sn1_result: 'Product', e1_base: 'A weak base finds a β-hydrogen',
  e1_arrows: 'Arrows: take H⁺, make C=C', e1_ts2: 'Transition state: π bond forming', e1_product: 'Alkene made, acid formed', e1_result: 'Product',
  sn2_meet: 'Nucleophile meets the carbon', sn2_meet_act: 'Nucleophile meets the carbon', sn2_attack: 'Attack from the back', sn2_ts: 'Transition state: five-coordinate',
  sn2_product: 'Inverted product', sn2_result: 'Product',
  e2_meet: 'Base meets the substrate', e2_anti: 'H anti to the leaving group', e2_arrows: 'Three arrows at once', e2_ts: 'Transition state: everything half-way',
  e2_product: 'Alkene made', e2_result: 'Product', e2_result_hofmann: 'Product (Hofmann)',
};
const capOf = (key, product) => (/_result$|_result_/.test(key) && product ? 'Major: ' + product : CAPTION[key] || key);

// ================================================================ the builder
const T = (s) => { if (onProgress) onProgress(s); };
export async function buildEpisode(OCL_, data_, smiles, reagentText, opts = {}){
  OCL = OCL_; M = OCL.Molecule; texts = data_.texts; onProgress = opts.onProgress || null;
  data = { rules: data_.rules, cat: data_.cat, additions: data_.additions };
  // ------------------------------------------------ 1. the engine
  T('Asking the engine');
  let mol0 = M.fromSmiles(smiles);
  if ((opts.before || []).length){ // earlier steps of a route: the step we animate works on their chosen product
    const beforeSteps = toSteps(data.cat, opts.before).map((x, i) => ({ ...x, site: opts.before[i].site }));
    const pre = runSequence(OCL, mol0, beforeSteps, data, opts.picks);
    const last = pre.steps[pre.steps.length - 1];
    if (pre.stopped !== null || !last.chosen) throw new Unsupported('an earlier step of the route does not give a product');
    mol0 = last.chosen.product.mol;
  }
  const [step] = toSteps(data.cat, [{ reagent: reagentText, solvent: opts.solvent, heat: !!opts.heat }]);
  if (!step.reagent) throw new Unsupported('unknown reagent: ' + reagentText);
  const r = step.reagent;
  const res = predict(OCL, mol0, r, { solvent: step.solvent, heat: step.heat, site: opts.site }, data);
  if (res.notCovered) throw new Unsupported('engine: not covered (' + res.notCovered + ')');
  if (res.needSite) throw new Unsupported('engine: several sites, pass { site }');
  if (res.activation) throw new Unsupported('alcohol activation only: no SN/E pathway to animate here (round 1 builds the pathways)');
  if (res.addition){ // alkene additions have their own builder (hydroboration first); same episode JSON
    const { buildAdditionEpisode } = await import('./episode-addition.js');
    return buildAdditionEpisode(OCL, data, texts, mol0, r, res, opts, T);
  }
  const options = stepOptions(res).filter((o) => ['SN1', 'SN2', 'E1', 'E2'].includes(o.pw));
  if (!options.length) throw new Unsupported('engine: no SN/E product');
  const want = opts.product ?? 'major';
  const chosen = want === 'major' ? options[0] : typeof want === 'number' ? options[want]
    : options.find((o) => (!want.pw || o.pw === want.pw) && (!want.via || (o.product.via || '').includes(want.via)) && (!want.idcode || o.product.idcode === want.idcode));
  if (!chosen) throw new Unsupported('no such product among the engine\'s: ' + JSON.stringify(want));
  const pw = chosen.pw, p = chosen.product, site = res.site;
  const m = analyse(OCL, mol0).mol; // the engine's own heavy-atom copy: site and product indices refer to it

  // ------------------------------------------------ 2. roles, flags, tokens (as reactions-ui.js mechOptions)
  const prelude = site.lg === 'OH' ? PRELUDE_OF[r.act] : null;
  const act = prelude && ACTIVATED[prelude];
  const roles = { ca: site.ca, lg: site.lgAtom, c: site.ca, cb: null, n: null, g: null, ab: null, y: null };
  const cations = (res.pathways[pw] && res.pathways[pw].cations) || [];
  const nuCharged = r.box === 'activator' ? true : /-\]|\[[A-Za-z]+-\]|\[OH-\]/.test((r.smiles && r.smiles[0]) || '') ;
  const solv = data.cat.solvents.find((s) => s.id === (step.solvent || r.solvent)) || { label: 'solvent', id: '' };
  const reagentBase = pw === 'E2' || (pw === 'E1' && solv.type === 'aprotic' && r.nu && r.box !== 'activator');
  const baseCharged = reagentBase && nuCharged;
  const flags = { major: p.rank === 'major', activated: !!act, nuNeutral: !nuCharged, e1: pw === 'E1', hofmann: pw === 'E2' && /Hofmann/.test(p.via || '') };
  if (pw === 'SN1' || pw === 'E1'){
    roles.c = p.centre ?? site.ca;
    if (['H', 'alkyl', 'ring'].includes(p.shift)){
      flags.shift = true; flags['shift' + { H: 'H', alkyl: 'Alkyl', ring: 'Ring' }[p.shift]] = true;
      roles.n = p.centre; roles.g = p.group ?? null;
    }
    flags.canShift = cations.some((c) => ['H', 'alkyl', 'ring'].includes(c.shift));
    const al = cations.find((c) => c.shift === 'allylic');
    if (site.allylic && al){
      flags.allylic = true; roles.y = al.centre;
      for (const b of neighbours(m, site.ca)) if (neighbours(m, al.centre).includes(b)) roles.ab = b;
      flags.allylicFar = p.shift === 'allylic';
    }
  }
  if (pw === 'E1' || pw === 'E2') roles.cb = p.beta ?? null;
  const tokens = { nu: nuCharged ? '−' : '', nuAfter: nuCharged ? '' : '+', nuDelta: nuCharged ? 'δ−' : 'δ+', base: baseCharged ? '−' : '', baseH: baseCharged ? '' : '+',
    lgBound: act ? act.bound : '', lgFree: act ? act.free : '−' };
  const tok = (v) => (typeof v === 'string' && v[0] === '@' ? tokens[v.slice(1)] ?? '' : v);

  // the frames the 2D viewer shows
  const template = TEMPLATES[pw];
  const allFrames = prelude ? [...PRELUDES[prelude], ...template.frames] : template.frames;
  const engineFrames = allFrames.filter((f) => frameApplies(f, flags, false)).map((f) => resolveFrame(f, flags));
  const humps = template.humps === 2 && flags.shift ? 3 : template.humps;
  const templateShow = new Set(template.show || []);

  // ------------------------------------------------ 3. replay the engine's product build: atom map and the fragment indices
  const replay = (() => {
    const same = (mol) => mol.getIDCode() === p.idcode;
    const n0 = m.getAllAtoms();
    if (pw === 'SN2'){
      const b = buildProduct(OCL, m, { replace: [{ atom: site.lgAtom, frag: r.nu }], del: site.lgAtoms.filter((a) => a !== site.lgAtom), invert: [site.ca] });
      if (same(b.mol)) return { map: b.map, mol: b.mol, nuFrag: fragIndices(n0, r.nu, true, site.lgAtom) };
    } else if (pw === 'SN1'){
      for (const c of cationPathways(OCL, m, site).pathways){
        if (p.centre !== undefined && c.centre !== p.centre) continue;
        const b = buildProduct(OCL, m, { del: site.lgAtoms, ...c.ops, attach: [{ to: c.centre, frag: r.nu }] });
        if (same(b.mol)) return { map: b.map, mol: b.mol, nuFrag: fragIndices(n0, r.nu, false, c.centre) };
      }
    } else if (pw === 'E1'){
      for (const c of cationPathways(OCL, m, site).pathways){
        if (p.centre !== undefined && c.centre !== p.centre) continue;
        for (const al of alkenesFrom(OCL, m, c.centre, { del: site.lgAtoms, ...c.ops })){
          if (p.beta !== undefined && al.beta !== p.beta) continue; // same ID code can come from another, equivalent, carbon: use the engine's
          for (const iso of alkeneProducts(OCL, m, al)) if (same(iso.mol)) return { map: iso.map, mol: iso.mol };
        }
      }
    } else {
      for (const al of alkenesFrom(OCL, m, site.ca, { del: site.lgAtoms })){
        if (p.beta !== undefined && al.beta !== p.beta) continue;
        for (const iso of alkeneProducts(OCL, m, al)) if (same(iso.mol)) return { map: iso.map, mol: iso.mol };
      }
    }
    return null;
  })();
  if (!replay) throw new Error('could not replay the engine product (ID code differs)');
  const productMol = replay.mol, pmap = replay.map;
  // buildProduct numbers a new fragment's atoms n0, n0+1 ... (the replaced atom keeps the leaving group's index)
  function fragIndices(n0, frag, replace, anchor){
    const f = frag.mol ? frag.mol : M.fromSmiles(frag.smiles);
    const out = []; let k = 0;
    for (let i = 0; i < f.getAtoms(); i++){ if (replace && i === frag.atom) out.push(anchor); else out.push(n0 + k++); }
    return out;
  }

  T('Matching atoms to the product');
  // ------------------------------------------------ 4. the substrate in 3D (a shape that suits the story)
  const LG = roles.lg, CA = roles.ca, CB = roles.cb, N = roles.n;
  const pool = [];
  for (let seed = 1; seed <= 8; seed++) for (const c of conformers(OCL, m, 40, seed)) pool.push(c);
  if (!pool.length) throw new Unsupported('no 3D conformer of the substrate (stereo not drawn?)');
  const eMin = Math.min(...pool.map((c) => c.e));
  const devAnti = (c, a, b, cc, d) => Math.abs(Math.abs(dihedral(c, a, b, cc, d)) - 180);
  let Smol = null, GH = null, HB = null;
  if (pw === 'E2' && !site.inRing){
    const a = antiConformers(OCL, m, CA, site.lgAtom, CB);
    if (!a.error){
      let opt = a.options[0];
      if (a.ref && a.options.length > 1){
        const c = cis2D(productMol, pmap[CA], pmap[CB], pmap[a.ref.ga], pmap[a.ref.gb]);
        opt = a.options.find((o) => o.cis === c) || opt;
      }
      Smol = opt.mol; HB = opt.h;
    }
  }
  if (!Smol){
    let best = null;
    for (const c of pool){
      const cm = c.mol, eRel = c.e - eMin;
      let score = 1.5 * eRel, h1 = null, h2 = null;
      if (pw === 'E2'){ // the β-H anti to the leaving group (trans-diaxial in a ring)
        const o = hydrogensOn(cm, CB).map((h) => ({ h, d: devAnti(cm, h, CB, CA, LG) })).sort((x, y) => x.d - y.d)[0];
        if (!o) continue;
        score += o.d; h2 = o.h;
      } else if (pw === 'SN2'){ // room behind the carbon for the nucleophile
        const back = unit(sub(posOf(cm, CA), posOf(cm, LG)));
        const spot = add(posOf(cm, CA), mul(back, 2.6));
        let clear = 9;
        for (let a = 0; a < cm.getAllAtoms(); a++) if (a !== CA && a !== LG) clear = Math.min(clear, dist(posOf(cm, a), spot));
        score -= 6 * Math.min(clear, 2.4);
      } else { // SN1 / E1
        if (flags.shift){
          const movers = flags.shiftH ? hydrogensOn(cm, N) : roles.g != null ? [roles.g] : [];
          const o = movers.map((g) => ({ g, d: devAnti(cm, g, N, CA, LG) })).sort((x, y) => x.d - y.d)[0];
          if (o){ score += o.d; h1 = o.g; }
        }
        if (CB != null){ // the β-H anti to the shifting group (or to the leaving group when nothing shifts)
          const centre = flags.shift ? N : CA, ref = flags.shift ? h1 : LG;
          if (ref != null){
            const o = hydrogensOn(cm, CB).map((h) => ({ h, d: devAnti(cm, h, CB, centre, ref) })).sort((x, y) => x.d - y.d)[0];
            if (!o) continue;
            score += o.d; h2 = o.h;
          } else h2 = hydrogensOn(cm, CB)[0];
        }
      }
      if (!best || score < best.score) best = { score, c, h1, h2 };
    }
    Smol = best.c.mol; GH = flags.shiftH ? best.h1 : null; HB = best.h2;
    if (flags.shiftAlkyl || flags.shiftRing) GH = null;
  }
  if (flags.shiftH && GH == null) GH = hydrogensOn(Smol, N)[0];
  T('Placing the substrate in 3D');
  const nS = Smol.getAllAtoms(), nHeavyS = m.getAtoms();
  const S = Array.from({ length: nS }, (_, i) => posOf(Smol, i));
  const subBonds = bondsOf(Smol);
  const lgHs = site.lgAtoms.flatMap((a) => hydrogensOn(Smol, a));
  const lgGroup = new Set([...site.lgAtoms, ...lgHs]);

  // ------------------------------------------------ 5. extra pieces: acid, nucleophile, base (rigid bodies), as atoms after the substrate's
  const atoms = [];
  for (let i = 0; i < nS; i++) atoms.push({ el: Smol.getAtomLabel(i), grp: 'sub', fc: Smol.getAtomCharge(i) });
  const newAtom = (el, grp) => { atoms.push({ el, grp }); return atoms.length - 1; };
  const bodies = {}; // name -> { ids[], rest[], attach, bonds[] (global ids) }
  function makeBody(name, grp, smiles, attachIdx, dropH = 0){
    const rb = restBody(smiles);
    let keep = rb.el.map((_, i) => i);
    if (dropH > 0){ // a charged nucleophile has fewer H's on its attacking atom than the neutral molecule the engine names
      const hs = keep.filter((i) => rb.el[i] === 'H' && rb.bonds.some((b) => (b.a === i && b.b === attachIdx) || (b.b === i && b.a === attachIdx)));
      const drop = new Set(hs.slice(hs.length - dropH));
      keep = keep.filter((i) => !drop.has(i));
    }
    const ids = new Map(keep.map((i) => [i, newAtom(rb.el[i], grp)]));
    if (grp === 'nu') for (const [i, id] of ids) atoms[id].fc = rb.charge[i] || 0; // an azide keeps its own charges
    return { name, ids, idList: [...ids.values()], rest: new Map(keep.map((i) => [ids.get(i), rb.p[i]])), restFromIdx: (i) => ids.get(i), attach: ids.get(attachIdx),
      bonds: rb.bonds.filter((b) => ids.has(b.a) && ids.has(b.b)).map((b) => ({ a: ids.get(b.a), b: ids.get(b.b), order: b.order })), el: rb.el, srcIdx: keep };
  }
  // the activator (alcohol prelude): a rigid body with an "act" atom the alcohol's O attacks and an "ax" atom that leaves it.
  // protonation: act = the acid's H, ax = the O or halogen it was on. PBr3 / SOCl2: act = P or S, ax = one of its halogens.
  const hasAcid = !!prelude;
  let acid = null, HP = null, HXID = null;
  if (hasAcid){
    const rb = restBody(r.smiles[0]);
    const adj = rb.el.map(() => []);
    for (const b of rb.bonds){ adj[b.a].push(b.b); adj[b.b].push(b.a); }
    let actIdx, axIdx;
    if (prelude === 'protonate'){
      axIdx = rb.el.findIndex((e, i) => e !== 'H' && adj[i].some((x) => rb.el[x] === 'H'));
      actIdx = adj[axIdx].find((x) => rb.el[x] === 'H');
    } else {
      actIdx = rb.el.findIndex((e) => e === 'P' || e === 'S');
      axIdx = adj[actIdx].find((x) => ['Br', 'Cl'].includes(rb.el[x]));
    }
    const side = new Set([axIdx]); // atoms that leave with ax
    const stack = [axIdx];
    while (stack.length){ const x = stack.pop(); for (const y of adj[x]) if (y !== actIdx && !side.has(y)){ side.add(y); stack.push(y); } }
    const ids = new Map();
    rb.el.forEach((e, i) => ids.set(i, newAtom(e, 'acid')));
    HP = ids.get(actIdx); HXID = ids.get(axIdx);
    acid = { ids, rb, actIdx, axIdx, axSide: side, bonds: rb.bonds.map((b) => ({ a: ids.get(b.a), b: ids.get(b.b), order: b.order })),
      bondO: O_ACT[rb.el[actIdx]] ?? 1.6, gap0: dist(rb.p[actIdx], rb.p[axIdx]), actSideIds: rb.el.map((e, i) => i).filter((i) => i !== actIdx && !side.has(i)).map((i) => ids.get(i)), axSideIds: [...side].map((i) => ids.get(i)) };
  }
  // the nucleophile (SN1 / SN2): built from the engine's own fragment so atoms line up with the product
  let nu = null;
  if (replay.nuFrag){
    const frag = r.nu;
    const fm = M.fromSmiles(frag.smiles);
    const attachProd = pmap[replay.nuFrag[frag.atom]];
    const prodH = productMol.getAllHydrogens(attachProd); // implicit and explicit
    // hydrogens on the attacking atom in the molecule the engine names minus those the product keeps
    const fragH = fm.getAllHydrogens(frag.atom);
    const surplus = Math.max(0, fragH - prodH);
    nu = makeBody('nu', 'nu', frag.smiles, frag.atom, nuCharged ? surplus : 0);
    nu.fragIdx = replay.nuFrag; // frag heavy atom i -> substrate-index space -> product atom via pmap
    nu.surplus = nuCharged ? 0 : surplus;
  }
  // the base (E2: the reagent; E1: the solvent / water)
  let base = null;
  if (pw === 'E2' || pw === 'E1'){
    let smi = null, charged = false;
    if (reagentBase){ smi = r.smiles[0]; charged = baseCharged; }
    else if (r.act === 'acid') smi = 'O';
    else smi = SOLVENT_SMILES[step.solvent || r.solvent] || (solv.id && SOLVENT_SMILES[solv.id]);
    if (!smi) throw new Unsupported('no base molecule for solvent ' + (solv.id || '?'));
    const bm = M.fromSmiles(smi);
    let attachIdx = 0;
    for (let i = 0; i < bm.getAtoms(); i++) if (bm.getAtomCharge(i) < 0) attachIdx = i;
    if (!charged) for (let i = 0; i < bm.getAtoms(); i++) if (['O', 'N', 'S'].includes(bm.getAtomLabel(i))){ attachIdx = i; break; }
    base = makeBody('base', 'base', smi, attachIdx);
    base.isWater = bm.getAtoms() === 1 && base.idList.length === 3;
    base.baseElement = bm.getAtomLabel(attachIdx);
  }

  // ------------------------------------------------ 6. the product in 3D, atom-mapped to the substrate and the nucleophile
  // pairs: [global id of a heavy source atom, product atom index]
  const pairs = [];
  for (let a = 0; a < nHeavyS; a++) if (!lgGroup.has(a) && pmap[a] >= 0 && !(replay.nuFrag && replay.nuFrag.includes(a) && a === site.lgAtom)) pairs.push({ id: a, prod: pmap[a], kind: 'sub' });
  if (nu){
    const f = M.fromSmiles(r.nu.smiles);
    for (let i = 0; i < f.getAtoms(); i++) pairs.push({ id: nu.restFromIdx ? nu.restFromIdx(i) : nu.ids.get(i), prod: pmap[replay.nuFrag[i]], kind: 'nu' });
  }
  T('Building the product in 3D');
  const Pcands = [];
  for (let seed = 1; seed <= 6; seed++) for (const c of conformers(OCL, productMol, 40, seed)) Pcands.push(c);
  if (!Pcands.length) throw new Unsupported('no 3D conformer of the product');
  const pMin = Math.min(...Pcands.map((c) => c.e));
  const subPairs = pairs.filter((x) => x.kind === 'sub');
  // atoms that stay put are used for the alignment; for an inversion leave out Cα's own neighbours (they flip)
  const nearCa = new Set(neighbours(m, CA));
  let anchors = pw === 'SN2' ? subPairs.filter((x) => x.id !== CA && !nearCa.has(x.id)) : subPairs;
  if (anchors.length < 3) anchors = subPairs;
  // interchangeable twins (two methyls on one carbon): try swapping their pairing, keep what moves least
  productMol.ensureHelperArrays(M.cHelperSymmetrySimple);
  const heavyNbr = (a) => neighbours(productMol, a).filter((x) => productMol.getAtomicNo(x) > 1)[0];
  const twins = [];
  for (let i = 0; i < subPairs.length; i++) for (let j = i + 1; j < subPairs.length; j++){
    const bi = subPairs[i].prod, bj = subPairs[j].prod;
    if (productMol.getSymmetryRank(bi) === productMol.getSymmetryRank(bj) && heavyNbr(bi) === heavyNbr(bj)) twins.push([i, j]);
  }
  // SN2: Cα stays and the nucleophile sits straight behind it, so the product is turned until it does (counted 3 times so it outweighs the far atoms)
  const holds = [];
  if (pw === 'SN2'){
    const back = unit(sub(S[CA], S[LG]));
    const nuPair = pairs.find((x) => x.kind === 'nu' && x.id === nu.attach);
    for (let k = 0; k < 3; k++){
      holds.push({ prod: subPairs.find((x) => x.id === CA).prod, to: S[CA] });
      holds.push({ prod: nuPair.prod, to: add(S[CA], mul(back, 1.5)) });
    }
  }
  const fitTo = (c, list) => {
    const to = [...list.map((x) => S[x.id]), ...holds.map((h) => h.to)], from = [...list.map((x) => posOf(c.mol, x.prod)), ...holds.map((h) => posOf(c.mol, h.prod))];
    const fit = kabsch(from, to);
    return { fit, rmsd: Math.sqrt(from.reduce((t, q, i) => t + dist(fit(q), to[i]) ** 2, 0) / from.length) };
  };
  let bestP = null;
  for (const c of Pcands){
    if (c.e > pMin + 3) continue;
    const sp = subPairs.map((x) => ({ ...x }));
    const sub2 = (s) => s.filter((x) => anchors.some((y) => y.id === x.id));
    let cur = fitTo(c, sub2(sp));
    for (let round = 0; round < 3; round++) for (const [i, j] of twins){
      const sw = sp.map((x) => ({ ...x }));
      [sw[i].prod, sw[j].prod] = [sw[j].prod, sw[i].prod];
      const t = fitTo(c, sub2(sw));
      if (t.rmsd < cur.rmsd - 1e-6){ sp[i].prod = sw[i].prod; sp[j].prod = sw[j].prod; cur = t; }
    }
    if (!bestP || cur.rmsd < bestP.rmsd) bestP = { c, fit: cur.fit, rmsd: cur.rmsd, sp };
  }
  T('Fitting the product to the substrate');
  const Pmol = bestP.c.mol;
  subPairs.forEach((x, i) => { x.prod = bestP.sp[i].prod; });
  const Pat = (b) => bestP.fit(posOf(Pmol, b));
  // the product position of every source atom that ends up in the product
  const P = new Map();
  for (const x of pairs) P.set(x.id, Pat(x.prod));
  // hydrogens: pool the source H's on each atom (the shifting H joins Cα, the β-H and surplus H's leave) and match them to the product's
  const hOn = (id) => (id < nS ? hydrogensOn(Smol, id) : nu && nu.ids && [...nu.ids.values()].includes(id) ? nu.hydrogensOf(id) : []);
  nu && (nu.hydrogensOf = (id) => nu.bonds.filter((b) => (b.a === id && atoms[b.b].el === 'H') || (b.b === id && atoms[b.a].el === 'H')).map((b) => (b.a === id ? b.b : b.a)));
  const surplusH = [];
  for (const x of pairs){
    let src = hOn(x.id).filter((h) => h !== HB && h !== GH && !lgGroup.has(h));
    if (flags.shiftH && x.id === CA) src = [...src, GH];
    const target = hydrogensOn(Pmol, x.prod);
    if (src.length < target.length) throw new Unsupported(`hydrogen count differs on atom ${x.id}: ${src.length} vs ${target.length}`);
    let best = null;
    for (const arr of arrangements(src, target.length)){ // arr[k] = the source H for target k
      const cost = arr.reduce((t, h, k) => t + dist(h < nS ? S[h] : [0, 0, 0], Pat(target[k])) ** 2 * (h < nS ? 1 : 0.01), 0);
      if (!best || cost < best.cost) best = { cost, arr };
    }
    best.arr.forEach((h, k) => P.set(h, Pat(target[k])));
    for (const h of src) if (!best.arr.includes(h)) surplusH.push(h);
  }
  // (the "surplus" hydrogens are the proton a neutral nucleophile gives away, e.g. R–OH2+ -> R–OH)
  if (nu) nu.surplusIds = nu.idList.filter((id) => !P.has(id));

  T('Matching hydrogens');
  // ------------------------------------------------ 7. pieces of geometry
  const regionOfAtom = new Map();
  {
    const centres = [CA];
    if (N != null) centres.push(N);
    if (CB != null) centres.push(CB);
    if (roles.y != null) centres.push(roles.y);
    const dists = centres.map((c) => graphDistance(Smol, [c]));
    for (let a = 0; a < nS; a++){
      if (lgGroup.has(a)) continue;
      let bi = 0;
      centres.forEach((c, i) => { if ((dists[i].get(a) ?? 99) < (dists[bi].get(a) ?? 99)) bi = i; });
      regionOfAtom.set(a, centres[bi]);
    }
  }
  // Cα (or the shifted cation) moves into the plane of its own neighbours when the leaving group has gone
  const neighbourPlane = (centre, skip) => {
    const ns = neighbours(Smol, centre).filter((a) => !skip.has(a));
    if (ns.length !== 3) return null;
    const c0 = centroid(ns.map((a) => S[a]));
    const n = unit(cross(sub(S[ns[1]], S[ns[0]]), sub(S[ns[2]], S[ns[0]])));
    return { foot: sub(S[centre], mul(n, dot(sub(S[centre], c0), n))) };
  };
  const planeCA = neighbourPlane(CA, lgGroup);
  const dCO = unit(sub(S[LG], S[CA]));
  // lone-pair directions of an O (acid approach): two tetrahedral candidates
  function lonePairDirs(){
    const a = unit(sub(S[CA], S[LG]));
    const hs = lgHs.length ? lgHs : [];
    if (!hs.length) return [dCO];
    const b = unit(sub(S[hs[0]], S[LG]));
    const bis = mul(unit(add(a, b)), -1), nrm = unit(cross(a, b));
    return [1, -1].map((s) => unit(add(mul(bis, Math.cos(rad(54.75))), mul(nrm, s * Math.sin(rad(54.75))))));
  }
  const clearance = (points, positions, skip) => {
    let d = Infinity;
    for (const q of points) positions.forEach((x, i) => { if (!skip.has(i)) d = Math.min(d, dist(q, x)); });
    return d;
  };
  const middle = centroid(S.slice(0, nS));
  // body placement: rigid body, attach atom at `at`, its lone-pair side turned toward `target` (so `axis` points from target to body)
  function outwardOf(b, attach){
    const nb = b.bonds.filter((x) => x.a === attach || x.b === attach).map((x) => (x.a === attach ? x.b : x.a));
    if (!nb.length) return [0, 0, 1];
    const o = mul(sum(nb.map((i) => unit(sub(b.rest.get(i), b.rest.get(attach))))), -1);
    return len(o) < 1e-3 ? mul(unit(sub(b.rest.get(nb[0]), b.rest.get(attach))), -1) : unit(o);
  }
  function placeBody(b, at, axis, roll){
    const turn = turnOnto(outwardOf(b, b.attach), mul(axis, -1));
    const out = new Map();
    for (const id of b.idList){
      const rel = sub(b.rest.get(id), b.rest.get(b.attach));
      let q = turn(add([0, 0, 0], rel), [0, 0, 0]);
      q = rotate(q, [0, 0, 0], axis, roll);
      out.set(id, add(at, q));
    }
    return out;
  }
  function bestRoll(b, target, axis, d0){
    let best = null;
    for (let k = 0; k < 12; k++){
      const roll = rad(30 * k);
      const near = placeBody(b, add(target, mul(axis, d0)), axis, roll);
      const far = placeBody(b, add(target, mul(axis, d0 + 1.3)), axis, roll);
      const c = clearance([...near.values(), ...far.values()], S, new Set([...lgGroup, ...(target < nS ? [target] : [])]));
      const spread = dist(centroid([...near.values()]), middle);
      const score = c + 0.08 * spread;
      if (!best || score > best.score) best = { score, roll };
    }
    return best.roll;
  }

  // acid approach (lone pair of the alcohol O), nucleophile axis, base axis
  // act sits at actPoint, ax gap further along a (away from O); everything on ax's side hangs off ax, the rest hangs off act
  const acidBodyAt = (a, roll, actPoint, gap) => {
    const rest = acid.rb.p, act = acid.actIdx, ax = acid.axIdx;
    const turn = turnOnto(unit(sub(rest[act], rest[ax])), mul(a, -1));
    const axPoint = add(actPoint, mul(a, gap));
    const out = new Map();
    acid.ids.forEach((id, i) => {
      if (i === act) return;
      const fromAx = acid.axSide.has(i);
      const q = rotate(turn(sub(rest[i], rest[fromAx ? ax : act]), [0, 0, 0]), [0, 0, 0], a, roll);
      out.set(id, add(fromAx ? axPoint : actPoint, q));
    });
    return out;
  };
  let acidChoice = null;
  if (hasAcid){
    for (const a of lonePairDirs()) for (let k = 0; k < 12; k++){
      const roll = rad(30 * k);
      const H1 = add(S[LG], mul(a, acid.bondO + 0.97));
      const pts = [...acidBodyAt(a, roll, H1, acid.gap0).values(), ...acidBodyAt(a, roll, add(S[LG], mul(a, acid.bondO)), acid.gap0 + 2.3).values()];
      const c = clearance(pts, S, new Set([LG, ...lgHs])) + 0.08 * dist(centroid(pts), middle);
      if (!acidChoice || c > acidChoice.c) acidChoice = { a, roll, c };
    }
  }
  const LP = acidChoice ? acidChoice.a : null;

  // where the nucleophile comes from
  let nuAxis = null, nuTarget = null, nuRoll = 0;
  if (nu){
    nuTarget = pw === 'SN2' ? CA : roles.c;
    if (pw === 'SN2') nuAxis = unit(sub(S[CA], S[LG])); // straight out of the back: 180 degrees to the leaving group
    else {
      const ns = neighbours(Smol, nuTarget).filter((a) => !lgGroup.has(a) && a !== GH && a !== roles.g);
      const nrm = ns.length >= 2 ? unit(cross(sub(S[ns[0]], S[nuTarget]), sub(S[ns[1]], S[nuTarget]))) : unit(sub(S[nuTarget], middle));
      const toP = sub(P.get(nu.attach), P.get(nuTarget));
      nuAxis = dot(nrm, toP) >= 0 ? nrm : mul(nrm, -1);
    }
    nuRoll = bestRoll(nu, nuTarget, nuAxis, bondLength(atoms[nu.attach].el, atoms[nuTarget].el) + 1.6);
  }
  // where the base comes from: along the β C–H bond, from outside
  let baseAxis = null, baseRoll = 0;
  if (base){
    // the base comes in along the C-H bond, unless a group that moves (or lands) in the way: then lean the line away from it
    const sDir = unit(sub(S[HB], S[CB]));
    // the proton leaves along the p-orbital of the new double bond: the normal of the plane its carbon ends up in
    const cbNeigh = neighbours(Smol, CB).filter((a) => a !== HB && !lgGroup.has(a));
    if (CB === CA && flags.shiftH) cbNeigh.push(GH);
    else if (CB === CA && roles.g != null && (flags.shiftAlkyl || flags.shiftRing)) cbNeigh.push(roles.g);
    let d0 = sDir;
    if (cbNeigh.length === 3 && cbNeigh.every((a) => P.has(a))){
      const [q0, q1, q2] = cbNeigh.map((a) => P.get(a));
      const nrm = unit(cross(sub(q1, q0), sub(q2, q0)));
      d0 = dot(nrm, sDir) >= 0 ? nrm : mul(nrm, -1);
    }
    const blockers = [];
    for (let a = 0; a < nS; a++){
      if (a === CB || a === HB || lgGroup.has(a) || a === GH) continue;
      blockers.push(S[a]);
      if (P.has(a)) blockers.push(P.get(a));
    }
    const side1 = anyPerp(d0), side2 = unit(cross(d0, side1));
    let bestAxis = { d: d0, score: -Infinity };
    const candidates = [{ d: d0, tilt: 0 }];
    for (const tilt of [20, 40, 60]) for (let k = 0; k < 8; k++){
      const az = rad(45 * k);
      const lean = add(mul(side1, Math.cos(az)), mul(side2, Math.sin(az)));
      candidates.push({ d: unit(add(mul(d0, Math.cos(rad(tilt))), mul(lean, Math.sin(rad(tilt))))), tilt });
    }
    for (const cand of candidates){
      let clear = 2.4;
      for (const L of [1.3, 2.2, 3.2, 3.7]){
        const pt = add(S[CB], mul(cand.d, L));
        for (const q of blockers) clear = Math.min(clear, dist(pt, q));
      }
      const score = clear - 0.012 * cand.tilt;
      if (score > bestAxis.score) bestAxis = { d: cand.d, score };
    }
    baseAxis = bestAxis.d;
    baseRoll = bestRoll(base, HB, baseAxis, 2.2);
  }

  // ------------------------------------------------ 8. role -> atom id, bond words from the engine frame
  const A = { ca: CA, lg: LG, c: roles.c, cb: CB, n: N, g: roles.g, ab: roles.ab, y: roles.y, gh: GH, hb: HB, nu: nu ? nu.attach : undefined, base: base ? base.attach : undefined, hp: HP ?? undefined, hx: HXID ?? undefined, act: HP ?? undefined, ax: HXID ?? undefined };
  const roleAtom = (role) => A[role] ?? undefined;
  const pairKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
  const resolvePair = (key) => { const [r1, r2] = key.split('-'); const a = roleAtom(r1), b = roleAtom(r2); return a == null || b == null ? null : [a, b]; };

  T('Making the frames');
  // ------------------------------------------------ 9. one frame
  const productName = (await nameMolecule(OCL, productMol)).name || '';
  const nuLabel = nuCharged ? (r.label || '').replace(/^(Na|K|Li)/, '') + '⁻' : (r.label || '');
  const vars = {
    Acid: r.label || '', X: act ? (r.id === 'h3po4' ? 'OPO₃H₂' : r.id === 'h2so4' ? 'OSO₃H' : (r.nu ? M.fromSmiles(r.nu.smiles).getAtomLabel(0) : '')) : (r.nu ? M.fromSmiles(r.nu.smiles).getAtomLabel(0) : ''),
    LG: act ? act.LG : site.lg, LGion: act ? act.LGion : LG_ION[site.lg] || `${site.lg}⁻`,
    Nu: r.nu ? (r.box === 'activator' ? M.fromSmiles(r.nu.smiles).getAtomLabel(0) + '⁻' : nuLabel) : '', NuAtom: r.nu ? M.fromSmiles(r.nu.smiles).getAtomLabel(r.nu.atom) : '',
    Base: reagentBase ? nuLabel : r.act === 'acid' ? 'H₂O' : solv.label, class: CLS_TEXT[site.cls],
    cation: CLS_TEXT[site.cls] + (site.allylic ? ' allylic' : site.benzylic ? ' benzylic' : ''),
    cation2: flags.shift ? CLS_TEXT[p.cationCarbons] || `${p.cationCarbons}°` : CLS_TEXT[site.cls], via: p.via || '', rank: p.rank || '', product: productName,
    stereo: stereoText(),
  };
  const substrateName = (await nameMolecule(OCL, mol0)).name || '';
  // plain names of the real species, used in captions, labels and the one-line summary
  const lgName = (act ? act.LGion : vars.LGion).replace(/ \(.*\)$/, '');     // Br⁻, TsO⁻, H₂O ...
  const lgPlain = lgName.replace(/[\u207a\u207b]/g, '');
  const nuName = vars.Nu;
  const baseName = vars.Base;
  // captions: at most 8 words, naming the real species and the event
  const CAP = {
    pro_meet: () => `${vars.Acid} meets ${substrateName}`, pro_attack: () => `O takes H\u207a from ${vars.Acid}`, pro_done: () => 'Water is ready to leave',
    cat_meet: () => `${lgName} will leave on its own`, cat_meet_act: () => `${lgName} leaves on its own`, cat_ionise: () => `Slow step: C\u2013${lgPlain} bond breaks`,
    cat_ts1: () => `Transition state: C\u2013${lgPlain} half broken`, cat_cation: () => `A flat ${vars.cation} carbocation forms`, allyl_resonance: () => 'C\u207a charge shared by two carbons',
    shift_h: () => 'The moving H jumps to C\u207a', shift_h_done: () => `Now a ${vars.cation2} carbocation, more stable`,
    shift_alkyl: () => 'An alkyl group jumps to C\u207a', shift_alkyl_done: () => `Now a ${vars.cation2} carbocation, more stable`,
    shift_ring: () => 'A ring bond swings to C\u207a', shift_ring_done: () => 'Ring grows; the cation is better',
    sn1_meet_nu: () => `${nuName} meets the carbocation`, sn1_meet_ion: () => `${nuName} meets the carbocation`, sn1_attack: () => `${nuName} attacks the flat C\u207a`,
    sn1_ts2: () => 'Transition state: new bond forming', sn1_product: () => 'The new bond is made', sn1_oxonium: () => 'An oxonium ion forms', sn1_deprotonate: () => 'A proton leaves the oxonium ion',
    e1_base: () => `${baseName} finds an H next to C\u207a`, e1_arrows: () => `${baseName} takes H\u207a, C=C forms`, e1_ts2: () => 'Transition state: C=C forming', e1_product: () => 'Alkene formed, H\u207a taken',
    sn2_meet: () => `${nuName} meets ${substrateName}`, sn2_meet_act: () => `${nuName} meets ${substrateName}`, sn2_attack: () => `${nuName} approaches from the back`,
    sn2_ts: () => `${nuName} bonds as ${lgName} leaves`, sn2_product: () => 'Inversion: the carbon flips',
    e2_meet: () => `${baseName} meets ${substrateName}`, e2_anti: () => `H and ${lgName} on opposite sides`, e2_arrows: () => `${baseName} takes H, ${lgName} leaves`,
    e2_ts: () => 'Transition state: all bonds half-way', e2_product: () => `Alkene formed; ${lgName} has left`,
  };
  const captionFor = (key) => (/_result_hofmann$/.test(key) ? `Product (Hofmann): ${productName}` : /_result$/.test(key) && productName ? `Product: ${productName}` : CAP[key] ? CAP[key]() : CAPTION[key] || key);
  const reagentSpecies = pw === 'SN2' || pw === 'SN1' ? (act ? vars.Acid : nuName) : pw === 'E2' ? baseName : (act ? vars.Acid : baseName);
  const summary = `${substrateName} + ${reagentSpecies} \u2192 ${productName} + ${lgName} (${pw}${opts.heat ? ', heat' : ''})`;
  function stereoText(){
    const S_ = texts.stereo;
    if (pw === 'SN2'){
      if (site.stereo === 'undefined') return S_.undefined;
      if (site.stereo === 'none') return S_.none;
      const from = m.getAtomCIPParity ? m.getAtomCIPParity(CA) : 0;
      return from ? S_.inversion.replace('{from}', from === 1 ? 'R' : 'S').replace('{to}', from === 1 ? 'S' : 'R') : S_.inversion_cistrans;
    }
    if (pw === 'SN1') return p.stereo === 'racemic' ? S_.racemic : S_.sn1_none;
    return p.ez ? S_.ez.replace('{ez}', p.ez) : p.ezNotCovered ? S_.ez_unknown : S_.ez_none;
  }
  const say = (key) => (texts.frames[key] ? texts.frames[key].text : key).replace(/\{(\w+)\}/g, (mm, k) => (k in vars ? vars[k] : mm)).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (mm, t, l) => l || t);

  const wordOf = (f, key) => { // the engine's bond word for a role pair, either way round
    if (!f.bonds) return undefined;
    const [r1, r2] = key.split('-');
    const v = f.bonds[key] ?? f.bonds[r2 + '-' + r1];
    return v === undefined ? undefined : tok(v);
  };
  const arrowFromBond = (f, key) => (f.arrows || []).some(([from]) => from === key || from === key.split('-').reverse().join('-'));
  const FAR = { H: 0.31 };
  void FAR;

  // progress variables read from the engine frame
  function progress(f){
    const show = new Set([...templateShow, ...(f.show || [])]);
    for (const x of f.hide || []) show.delete(x);
    const lgWord = wordOf(f, 'ca-lg');
    const lgState = lgWord === undefined ? (arrowFromBond(f, 'ca-lg') ? 'breaking' : 'solid') : lgWord === 'solid' && arrowFromBond(f, 'ca-lg') ? 'breaking' : lgWord;
    const pull = f.pull ?? 0;
    const nuWord = wordOf(f, 'nu-ca') ?? wordOf(f, 'nu-c');
    const piWord = wordOf(f, 'c-cb') ?? wordOf(f, 'ca-cb');
    let e = 0;
    if (pw === 'SN1' || pw === 'SN2') e = nuWord === 'solid' ? 1 : nuWord === 'partial' ? 0.5 : nu && show.has('nu') ? Math.min(0.35, pull * 0.4) : 0;
    else e = piWord === 'double' ? 1 : piWord === 'pdouble' ? 0.5 : Math.min(0.35, pull * 0.4);
    const shiftProg = !flags.shift || flags.allylic ? 0 : f.move || f.moved ? 1 : (f.arrows || []).some(([from]) => /^n-/.test(from)) ? 0.5 : 0;
    return { show, lgState, e, shiftProg, pull, nuWord, piWord };
  }

  // frame index within each phase (for the leaving group's drift and the acid's trailing frame)
  const prog = engineFrames.map(progress);
  const firstGone = prog.findIndex((q) => q.lgState === 'none');
  const showsAct = (q) => q.show.has('hp') || q.show.has('act');
  const lastAcidFrame = prog.reduce((t, q, i) => (showsAct(q) || q.show.has('hx') || q.show.has('ax') ? i : t), -1);

  function acidStage(i){
    const f = engineFrames[i], q = prog[i];
    const bonded = f.bonds && (f.bonds['lg-act'] === 'solid' || f.bonds['lg-hp'] === 'solid');
    if (showsAct(q) && f.arrows && f.arrows.length) return 'attack';
    if (showsAct(q) && !bonded) return 'meet';
    return showsAct(q) || q.show.has('hx') || q.show.has('ax') ? 'done' : 'after';
  }
  function placeFrame(i){
    const f = engineFrames[i], q = prog[i];
    const out = new Array(atoms.length).fill(null);
    const vis = new Array(atoms.length).fill(1);
    // how far each region has moved from substrate to product
    const w = (centre) => {
      let v = q.e;
      if (flags.shift && (centre === CA || centre === N)) v = Math.max(q.shiftProg, q.e);
      if (flags.allylic && (centre === CA || centre === roles.y)) v = q.e;
      return v;
    };
    // flatten Cα once the leaving group is going (SN1 / E1 only)
    const flat = pw === 'SN1' || pw === 'E1' ? (q.lgState === 'breaking' ? 0.3 : q.lgState === 'partial' ? 0.65 : q.lgState === 'none' ? 1 : 0) : 0;
    const base0 = S.map((x) => x.slice());
    if (flat > 0 && planeCA) base0[CA] = lerp(S[CA], planeCA.foot, flat);
    // heavy atoms and ordinary hydrogens: between the (flattened) substrate and the product shape
    for (let a = 0; a < nS; a++){
      if (lgGroup.has(a) || a === GH || a === HB || surplusH.includes(a)) continue;
      if (atoms[a].el === 'H') continue;
      const wt = P.has(a) ? w(regionOfAtom.get(a)) : 0;
      out[a] = P.has(a) ? lerp(base0[a], P.get(a), wt) : base0[a];
    }
    for (let a = 0; a < nS; a++){
      if (atoms[a].el !== 'H' || lgGroup.has(a) || a === GH || a === HB) continue;
      const par = neighbours(Smol, a)[0];
      const wt = P.has(a) ? w(regionOfAtom.get(par)) : 0;
      const vS = sub(base0[a], base0[par]);
      if (!P.has(a) || wt === 0){ out[a] = add(out[par], vS); continue; }
      const vP = sub(P.get(a), P.get(par));
      out[a] = add(out[par], mul(unit(lerp(unit(vS), unit(vP), wt)), len(vS) * (1 - wt) + len(vP) * wt));
    }
    // leaving group rides with Cα and slides out along the old C–LG line
    const slideAfter = firstGone < 0 ? 0 : i - firstGone;
    const slide = q.lgState === 'solid' ? 0 : q.lgState === 'breaking' ? 0.35 : q.lgState === 'partial' ? (pw === 'SN2' || pw === 'E2' ? 0.6 : 0.9) : Math.min(3.3, 1.7 + 0.8 * slideAfter);
    const shiftCa = sub(out[CA], S[CA]);
    for (const a of lgGroup) out[a] = add(add(S[a], shiftCa), mul(dCO, slide));
    const lgNeutral = tokens.lgFree === '';
    if (lgNeutral && q.lgState === 'none' && slideAfter >= 2) for (const a of lgGroup) vis[a] = 0;
    // the activator: act rides on the alcohol's O (it becomes part of the leaving group), ax steps away
    if (acid){
      const stage = acidStage(i);
      const D = { meet: [acid.bondO + 0.97, acid.gap0], attack: [acid.bondO + 0.27, acid.gap0 + 0.22], done: [acid.bondO, acid.gap0 + 1.12], after: [acid.bondO, acid.gap0 + 2.32] }[stage];
      const slide2 = mul(dCO, slide);
      const actAt = add(S[LG], mul(LP, D[0]));
      out[HP] = add(add(actAt, slide2), shiftCa);
      const bodyPos = acidBodyAt(LP, acidChoice.roll, actAt, D[1]);
      for (const [id, pt] of bodyPos) out[id] = add(add(pt, slide2), shiftCa);
      const showAx = i <= lastAcidFrame + 1;
      for (const id of acid.axSideIds) vis[id] = showAx ? 1 : 0;
      // a neutral leaving group that has gone takes its activator atoms with it
      if (lgNeutral && q.lgState === 'none' && slideAfter >= 2) for (const id of [HP, ...acid.actSideIds]) vis[id] = 0;
      // SOCl2 / TsCl: the O-H proton is taken by the chloride that left
      if (prelude !== 'protonate' && lgHs.length){
        const deprotAt = engineFrames.findIndex((fr) => fr.proton && /deprot/.test(String(fr.text)));
        if (deprotAt >= 0){
          if (i === deprotAt) for (const h of lgHs) out[h] = add(out[h], mul(unit(sub(out[h], out[LG])), 1.0)); // steps off the O toward the chloride's side
          if (i > deprotAt) for (const h of lgHs) vis[h] = 0;
        }
      }
    }
    // the beta-H's rough place first, so a shifting group can keep clear of it (the base branch below sets its final place)
    if (base) out[HB] = add(out[CB], mul(unit(lerp(unit(sub(S[HB], S[CB])), baseAxis, w(CB))), len(sub(S[HB], S[CB]))));
    // the shifting hydride / group, on its way between n and Cα
    if (flags.shiftH){
      const onN = add(out[N], sub(S[GH], S[N]));
      out[GH] = q.shiftProg === 0 ? onN : q.shiftProg === 1 ? P.get(GH) : bridgePoint(GH, 1.2, out);
    } else if (flags.shiftAlkyl && roles.g != null){
      const group = branch(Smol, roles.g, new Set([N]));
      const delta = q.shiftProg === 0 ? [0, 0, 0] : q.shiftProg === 1 ? [0, 0, 0] : sub(bridgePoint(roles.g, 1.75, out), out[roles.g]);
      for (const a of group) if (out[a]) out[a] = add(out[a], delta);
    }
    // the β-H and the base (E1 / E2): the base comes in along the C–H line
    if (base){
      const cb = out[CB];
      const ch = len(sub(S[HB], S[CB]));
      const stateBH = wordOf(f, 'base-hb'), stateCH = wordOf(f, 'cb-hb');
      const showBase = q.show.has('base');
      const bl = bondLength(base.baseElement, 'H'); // O–H ≈ 0.97
      let hbAt, baseAt;
      if (stateBH === 'solid' && stateCH === 'none'){
        const D = f.result ? 3.7 : 3.2;
        baseAt = add(cb, mul(baseAxis, D)); hbAt = sub(baseAt, mul(baseAxis, Math.max(0.97, bl)));
      } else if (stateBH === 'partial'){
        hbAt = add(cb, mul(baseAxis, 1.3)); baseAt = add(hbAt, mul(baseAxis, bl + 0.23));
      } else {
        const L = ch + (arrowToHb(f) ? 0.03 : 0);
        // the C-H turns from the substrate's direction toward the p-orbital axis as its carbon flattens
        hbAt = add(cb, mul(unit(lerp(unit(sub(S[HB], S[CB])), baseAxis, w(CB))), L));
        const gap = bl + 0.75 + 2.4 * (1 - clamp((f.pull ?? 0) / 0.85, 0, 1));
        baseAt = add(hbAt, mul(baseAxis, gap));
      }
      out[HB] = hbAt;
      const placed = placeBody(base, baseAt, baseAxis, baseRoll);
      // water sheds its bent shape as the proton arrives (104.5 deg -> pyramidal H3O+)
      for (const [id, pt] of placed) out[id] = pt;
      for (const id of base.idList) vis[id] = showBase ? 1 : 0;
      if (base.isWater && showBase) waterShape(base, baseAt, baseAxis, stateBH === 'solid' && stateCH === 'none' ? 1 : stateBH === 'partial' ? 0.5 : 0, out);
    } else if (HB != null){
      out[HB] = add(out[CB], sub(S[HB], S[CB]));
    }
    // nucleophile
    if (nu){
      const target = out[nuTarget];
      const bl = bondLength(atoms[nu.attach].el, atoms[nuTarget].el);
      const solid = q.nuWord === 'solid' || q.e >= 1;
      if (solid){
        // bonded: the same rigid body, now bl from the carbon (its own shape is kept, so nothing swings round between frames)
        const placed = placeBody(nu, add(target, mul(nuAxis, bl)), nuAxis, nuRoll);
        for (const [id, pt] of placed) out[id] = pt;
        // the proton a neutral nucleophile gives away drifts off along its O-H line in the frame that says so
        if (f.proton) for (const h of nu.surplusIds) out[h] = add(out[h], mul(unit(sub(out[h], out[nu.attach])), 1.2));
      } else {
        const d = bl + (q.nuWord === 'partial' ? 0.5 : 0.55 + 3.0 * (1 - clamp((f.pull ?? 0) / 0.85, 0, 1)));
        const placed = placeBody(nu, add(target, mul(nuAxis, d)), nuAxis, nuRoll);
        for (const [id, pt] of placed) out[id] = pt;
      }
      for (const id of nu.idList) vis[id] = q.show.has('nu') ? 1 : 0;
      // the proton a neutral nucleophile gives away has left (to the solvent) by the result frame
      if (flags.nuNeutral && f.result) for (const id of nu.surplusIds) vis[id] = 0;
    }
    return { pos: out, vis, slide };
  }
  const arrowToHb = (f) => (f.arrows || []).some(([from, to]) => to === 'hb' || from === 'cb-hb');
  function waterShape(b, O, axis, t, out){
    const side = unit(reject(sub(out[b.idList.find((x) => atoms[x].el === 'H')], O), axis));
    const th = 52.25 + 15.75 * t, be = 90 - 26.6 * t;
    const w = unit(cross(axis, side.every((x) => Number.isFinite(x)) && len(side) > 1e-6 ? side : anyPerp(axis)));
    const sd = len(side) > 1e-6 ? side : anyPerp(axis);
    const d = (s) => add(mul(axis, Math.cos(rad(th))), mul(add(mul(sd, Math.cos(rad(be))), mul(w, s * Math.sin(rad(be)))), Math.sin(rad(th))));
    const hs = b.idList.filter((x) => atoms[x].el === 'H');
    hs.forEach((h, k) => { out[h] = add(O, mul(d(k === 0 ? 1 : -1), 0.97)); });
  }
  // the half-way point of a shifting group: d from both carbons, on the circle around the n--Cα line, at the spot that keeps both moves (start -> half-way -> landing) shortest
  const shiftGroup = roles.g != null && (flags.shiftAlkyl || flags.shiftRing) ? branch(Smol, roles.g, new Set([N])) : new Set();
  function bridgePoint(gid, d, out){
    const cN = out[N], cA = out[CA], axis = unit(sub(cA, cN));
    const startAt = add(cN, sub(S[gid], S[N]));
    const endAt = P.get(gid);
    const midC = mul(add(cN, cA), 0.5);
    const x = dist(cN, cA) / 2;
    const radius = Math.sqrt(Math.max(0.05, d * d - x * x));
    const u = anyPerp(axis), v = unit(cross(axis, u));
    let best = null;
    for (let k = 0; k < 72; k++){
      const phi = rad(5 * k);
      const m = add(midC, mul(add(mul(u, Math.cos(phi)), mul(v, Math.sin(phi))), radius));
      let near = 9;
      for (let id = 0; id < nS; id++){
        if (id === N || id === CA || id === gid || lgGroup.has(id) || (flags.shiftAlkyl || flags.shiftRing) && shiftGroup.has(id)) continue; // the moving group's own atoms do not count
        const q = out[id] || add(S[id], sub(out[CA], S[CA])); // not placed yet (the beta-H): where it is, give or take
        near = Math.min(near, dist(m, q));
      }
      const worst = Math.max(dist(startAt, m), dist(m, endAt)) + 2 * Math.max(0, 1.5 - near); // short moves, and not on top of a neighbour
      if (!best || worst < best.worst) best = { worst, m };
    }
    return best.m;
  }

  // ------------------------------------------------ 10. bonds, charges, arrows, density per frame
  const extraBondPairs = []; // bonds that exist only through the engine's role words (ca-gh, nu-ca, base-hb, hp-hx ...)
  function bondList(i, vis){
    const f = engineFrames[i], q = prog[i];
    const over = new Map();
    for (const key of Object.keys(f.bonds || {})){
      const pr = resolvePair(key);
      if (!pr) continue;
      over.set(pairKey(pr[0], pr[1]), tok(f.bonds[key]));
    }
    const out = [];
    const fromBond = new Set();
    for (const [from] of f.arrows || []) if (from.includes('-') && !from.startsWith('lp:')){ const pr = resolvePair(from); if (pr) fromBond.add(pairKey(pr[0], pr[1])); }
    const seen = new Set();
    const push = (a, b, order, state) => { const k = pairKey(a, b); if (seen.has(k)) return; seen.add(k); out.push({ a, b, order, state }); };
    for (const b of subBonds){
      const key = pairKey(b.a, b.b), word = over.get(key);
      if (surplusH.includes(b.a) || surplusH.includes(b.b)) continue;
      if (acid && prelude !== 'protonate' && f.proton && (lgHs.includes(b.a) || lgHs.includes(b.b))) continue; // drawn below as breaking
      if (word === 'none') continue;
      let order = b.order, state = 'solid';
      if (word === 'single') order = 1; else if (word === 'double') order = 2;
      else if (word === 'partial') state = 'partial';
      else if (word === 'pdouble'){ order = 2; state = 'forming'; }
      if (state === 'solid' && fromBond.has(key)) state = 'breaking';
      push(b.a, b.b, order, state);
    }
    // bonds the substrate drawing does not have: made by the engine's words, or "forming" under a lone-pair arrow
    for (const [key, word] of over){
      if (seen.has(key) || word === 'none') continue;
      const [a, b] = key.split('-').map(Number);
      push(a, b, word === 'double' || word === 'pdouble' ? 2 : 1, word === 'partial' ? 'partial' : word === 'pdouble' ? 'forming' : fromBond.has(key) ? 'breaking' : 'solid');
    }
    for (const [from, to] of f.arrows || []){
      const fr = from.startsWith('lp:') ? from.slice(3) : from;
      if (fr.includes('-') || to.includes('-')) continue;
      const a = roleAtom(fr), b = roleAtom(to);
      if (a == null || b == null || seen.has(pairKey(a, b))) continue;
      push(a, b, 1, 'forming');
    }
    // hydride / alkyl shift frame: the group is bridging, so show its new bond forming
    if (flags.shift && !flags.allylic && q.shiftProg === 0.5){
      const mover = flags.shiftH ? GH : roles.g;
      if (mover != null) push(CA, mover, 1, 'forming');
    }
    // rigid pieces. act is bonded to ax until the alcohol's O takes it, then to that O
    const stage = acid ? acidStage(i) : null;
    if (acid){
      for (const b of acid.bonds){
        const actAx = (b.a === HP && b.b === HXID) || (b.b === HP && b.a === HXID);
        if (actAx && (stage === 'done' || stage === 'after')) continue;
        push(b.a, b.b, b.order, 'solid');
      }
      if (stage === 'attack') push(HP, LG, 1, 'forming');
      if (stage === 'done' || stage === 'after') push(HP, LG, 1, 'solid');
      // the proton passing from the O to the chloride (SOCl2 / TsCl)
      if (prelude !== 'protonate' && f.proton && lgHs.length){ push(lgHs[0], LG, 1, 'breaking'); }
    }
    const isSurplus = (id) => nu && nu.surplusIds.includes(id);
    for (const body of [nu, base].filter(Boolean)) for (const b of body.bonds){
      if (body === nu && (isSurplus(b.a) || isSurplus(b.b))) continue; // drawn below
      push(b.a, b.b, b.order, 'solid');
    }
    // surplus H on the nucleophile
    if (nu) for (const h of nu.surplusIds) push(nu.attach, h, 1, f.proton ? 'breaking' : 'solid');
    // the acid's own H on the O it donates to, once it has moved
    return out.filter((b) => vis[b.a] && vis[b.b]);
  }
  function chargesFor(i){
    const f = engineFrames[i], q = prog[i];
    const charges = {};
    if (q.lgState !== 'none' && tokens.lgBound) charges.lg = tokens.lgBound;
    for (const [role, c] of Object.entries(f.charges || {})) charges[role] = tok(c);
    const deltas = {};
    for (const [role, d] of Object.entries(f.deltas || {})){ const v = tok(d); if (v && !charges[role]) deltas[role] = v; }
    const charge = new Map(), delta = new Map();
    const sign = (t) => (/[−-]/.test(t) ? -1 : /\+/.test(t) ? 1 : 0);
    for (const [role, c] of Object.entries(charges)) if (roleAtom(role) != null && c) charge.set(roleAtom(role), sign(c));
    for (const [role, d] of Object.entries(deltas)) if (roleAtom(role) != null) delta.set(roleAtom(role), sign(d));
    if (f.resonance){ // allyl cation: the + is shared, so both ends are only partly positive
      for (const [role, c] of Object.entries({ ...charges, ...(f.resonance.charges || {}) })) if (c === '+' && roleAtom(role) != null){ charge.delete(roleAtom(role)); delta.set(roleAtom(role), 1); }
    }
    // neutral water that is the leaving group has no charge once it has gone; the base picks up the proton
    return { charge, delta };
  }
  function lonePairDir(id, towardId, pos){
    const nb = [];
    for (const b of lastBonds) if (b.a === id) nb.push(b.b); else if (b.b === id) nb.push(b.a);
    const toT = towardId != null ? unit(sub(pos[towardId], pos[id])) : null;
    if (nb.length <= 1 && toT) return toT;
    if (!nb.length) return toT || [0, 0, 1];
    const o = mul(sum(nb.map((x) => unit(sub(pos[x], pos[id])))), -1);
    const away = len(o) > 1e-3 ? unit(o) : anyPerp(unit(sub(pos[nb[0]], pos[id])));
    return toT ? unit(add(mul(away, 0.6), mul(toT, 0.4))) : away;
  }
  let lastBonds = [];
  function anchor(spec, pos, towardSpec){
    if (spec.startsWith('lp:') || spec === 'base' || spec === 'nu'){
      const role = spec.startsWith('lp:') ? spec.slice(3) : spec;
      const a = roleAtom(role); if (a == null) return null;
      const toward = towardSpec && !towardSpec.includes('-') ? roleAtom(towardSpec.replace('lp:', '')) : null;
      return { p: add(pos[a], mul(lonePairDir(a, toward ?? null, pos), 0.8)), ref: { lp: a } };
    }
    if (spec.includes('-')){
      const pr = resolvePair(spec); if (!pr) return null;
      return { p: mul(add(pos[pr[0]], pos[pr[1]]), 0.5), ref: { bond: pr } };
    }
    const a = roleAtom(spec); if (a == null) return null;
    return { p: pos[a], ref: { atom: a } };
  }
  function arrowsFor(i, pos, vis){
    const f = engineFrames[i], out = [];
    const shown = pos.filter((x, id) => x && vis[id]);
    const centre = centroid(shown);
    for (const [from, to] of f.arrows || []){
      const p0 = anchor(from, pos, to), p1 = anchor(to, pos);
      if (!p0 || !p1) continue;
      const fa = roleAtom(from.replace('lp:', '')); void fa;
      const mid = mul(add(p0.p, p1.p), 0.5), chord = sub(p1.p, p0.p);
      let o = reject(sub(mid, centre), unit(chord));
      if (len(o) < 0.2) o = anyPerp(unit(chord));
      const bend = add(mid, mul(unit(o), Math.max(1.8, 0.7 * len(chord))));
      const mt = arrowMeaning(from, to);
      out.push({ from: p0.ref, to: p1.ref, kind: 'pair', meaning: mt.meaning, label: mt.label, pts: [p0.p, bend, p1.p] });
    }
    return out;
  }
  // What an arrow MEANS, from its from/to roles: forms (new bond), break (toward a leaving group),
  // proton (a proton moves), shift (1,2-shift). Anything else is 'other' and drawn white.
  const symOf = (role) => { const a = A[role]; return a != null && atoms[a] ? atoms[a].el : '?'; };
  function arrowMeaning(from, to){
    const parts = [...from.replace('lp:', '').split('-'), ...to.replace('lp:', '').split('-')];
    const has = (...r) => parts.some((x) => r.includes(x));
    // the electrons of a C-H bond forming the new pi bond are a NEW BOND, not a moving proton
    if (from === 'cb-hb') return { meaning: 'forms', label: 'C\u2013H becomes C=C' };
    if (has('hb', 'hp')){
      if (from === 'hp-hx') return { meaning: 'proton', label: 'H\u2013' + symOf('hx') + ' breaks' };
      const who = from === 'base' ? baseName : from.startsWith('lp:') ? symOf(from.slice(3)) : symOf(from);
      return { meaning: 'proton', label: who + ' takes H\u207a' };
    }
    if (has('gh', 'g')){
      if (from === 'n-gh' || to === 'gh') return { meaning: 'shift', label: 'H shifts' };
      return { meaning: 'shift', label: flags.shiftRing ? 'ring bond shifts' : 'CH\u2083 shifts' };
    }
    if (from === 'ca-lg') return { meaning: 'break', label: 'C\u2013' + symOf('lg') + ' breaks' };
    if (from === 'act-ax') return { meaning: 'break', label: symOf('act') + '\u2013' + symOf('ax') + ' breaks' };
    if (from === 'nu') return { meaning: 'forms', label: (nuName || symOf('nu')) + ' bonds to C' };
    if (from === 'base') return { meaning: 'forms', label: baseName + ' bonds to H' };
    if (from.startsWith('lp:')) return { meaning: 'forms', label: symOf(from.slice(3)) + ' attacks ' + symOf(to.replace('lp:', '')) };
    return { meaning: 'other', label: from + ' \u2192 ' + to };
  }
  // plain-word labels for the atoms that react. role = the colour group: forms (gold), break (magenta), proton (cyan), shift (orange), none (grey)
  function tagsFor(vis, bonds, charge){
    const tags = [], seen = new Set();
    const between = (x, y, solidOnly) => bonds.some((b) => ((b.a === x && b.b === y) || (b.a === y && b.b === x)) && (!solidOnly || b.state === 'solid'));
    const add1 = (id, text, role) => { if (id != null && vis[id] && !seen.has(id)){ seen.add(id); tags.push({ id, text, role: role || '' }); } };
    if (A.ca != null){
      if ((charge.get(A.ca) || 0) > 0) add1(A.ca, 'C\u207a carbocation');
      else if (A.lg != null && between(A.ca, A.lg, false)) add1(A.ca, pw === 'SN2' ? 'carbon under attack' : `carbon losing ${lgPlain}`);
    }
    if (A.hb != null && A.base != null && vis[A.base] && !between(A.hb, A.base, true)) add1(A.hb, 'H the base takes', 'proton');
    if (A.hp != null && atoms[A.hp] && atoms[A.hp].el === 'H' && !(A.lg != null && between(A.hp, A.lg, true))) add1(A.hp, `H\u207a from ${vars.Acid}`, 'proton');
    add1(A.gh, 'moving H', 'shift');
    if (A.g != null && (flags.shiftAlkyl || flags.shiftRing)) add1(A.g, flags.shiftRing ? 'moving ring C' : shiftGroup.size === 1 ? 'moving CH\u2083' : 'moving alkyl group', 'shift');
    if (A.lg != null) add1(A.lg, `leaving ${lgName}`, 'break');
    if (A.nu != null && !(between(A.nu, A.ca, true) || (A.c != null && between(A.nu, A.c, true)))) add1(A.nu, `incoming ${nuName}`, 'forms');
    add1(A.base, `base ${baseName}`, 'proton');
    return tags;
  }
  const FOCUS_ROLES = ['ca', 'lg', 'c', 'cb', 'n', 'gh', 'g', 'hb', 'base', 'nu', 'hp', 'hx', 'y', 'ab'];
  function focusFor(i, arrows, vis){
    const f = engineFrames[i];
    const ids = new Set();
    for (const a of arrows) for (const x of [a.from, a.to]){ if (x.atom != null) ids.add(x.atom); if (x.lp != null) ids.add(x.lp); if (x.bond) x.bond.forEach((b) => ids.add(b)); }
    for (const role of [...Object.keys(f.charges || {}), ...Object.keys(f.deltas || {})]) if (roleAtom(role) != null) ids.add(roleAtom(role));
    for (const key of Object.keys(f.bonds || {})){ const pr = resolvePair(key); if (pr && !(wordOf(f, key) === 'solid')) pr.forEach((a) => ids.add(a)); }
    if (f.hill === 'shiftTs') for (const role of ['n', 'ca', 'gh', 'g']) if (roleAtom(role) != null) ids.add(roleAtom(role));
    void FOCUS_ROLES;
    const out = [...ids].filter((id) => vis[id]);
    return out.length ? out : [CA, LG].filter((id) => vis[id]);
  }

  // ------------------------------------------------ 11. assemble
  const STATE_FOR_DENSITY = { solid: 'full', breaking: 'breaking', forming: 'forming', partial: 'partial' };
  const round = (v) => Math.round(v * 1000) / 1000;
  const frames = [];
  let keyIdx = engineFrames.findIndex((f) => /^shift_/.test(typeof f.text === 'string' ? f.text : '') && !/_done$/.test(f.text));
  if (keyIdx < 0) keyIdx = engineFrames.findIndex((f) => f.text === 'allyl_resonance');
  if (keyIdx < 0) keyIdx = engineFrames.findIndex((f) => f.ts);
  if (keyIdx < 0) keyIdx = 0;
  engineFrames.forEach((ef, i) => {
    const { pos, vis } = placeFrame(i);
    for (let id = 0; id < atoms.length; id++) if (!pos[id]){ pos[id] = [0, 0, 0]; vis[id] = 0; }
    const bonds = bondList(i, vis);
    lastBonds = bonds;
    const { charge, delta } = chargesFor(i);
    const idx = new Map(), gAtoms = [];
    atoms.forEach((a, id) => { if (vis[id]){ idx.set(id, gAtoms.length); gAtoms.push({ el: a.el, charge: charge.get(id) || 0, delta: delta.get(id) || 0 }); } });
    const gBonds = bonds.map((b) => ({ a: idx.get(b.a), b: idx.get(b.b), order: b.order, state: b.order === 2 && b.state === 'forming' ? 'pdouble' : STATE_FOR_DENSITY[b.state] || 'full' }));
    const dens = density({ atoms: gAtoms, bonds: gBonds });
    const arrows = arrowsFor(i, pos, vis);
    frames.push({
      n: i + 1,
      text: ef.text,
      caption: captionFor(ef.text),
      say: say(ef.text),
      hill: ef.hill,
      ts: !!ef.ts,
      key: i === keyIdx,
      result: !!ef.result,
      atoms: atoms.map((a, id) => {
        const d = idx.has(id) ? dens.atoms[idx.get(id)] : { score: 0, level: 'neutral' };
        return { x: round(pos[id][0]), y: round(pos[id][1]), z: round(pos[id][2]), charge: charge.get(id) || 0, delta: delta.get(id) || 0, density: round(d.score), level: d.level, vis: vis[id] };
      }),
      bonds,
      arrows: arrows.map((a) => ({ ...a, pts: a.pts.map((pt) => pt.map(round)) })),
      focus: focusFor(i, arrows, vis),
      tags: tagsFor(vis, bonds, charge),
    });
  });

  return {
    id: opts.id || 'episode',
    title: opts.title || `${smiles} + ${reagentText}${opts.heat ? ', heat' : ''}`,
    summary,
    smiles: m.toSmiles ? M.fromSmiles(smiles).toIsomericSmiles() : smiles,
    substrateSmiles: mol0.toIsomericSmiles(),
    reagent: reagentText + (opts.heat ? ', heat' : ''),
    product: { smiles: p.smiles, idcode: p.idcode, name: productName, rank: p.rank, via: p.via || '' },
    engine: { pathway: pw, lamps: res.lamps, roles, flags, shift: p.shift || null, prelude: prelude || null, humps },
    atoms: atoms.map((a, id) => ({ id, el: a.el, grp: a.grp, fc: a.fc || 0 })), // fc: formal charge of the molecule itself (nitro, azide ...), not the reaction charges
    roles: { ca: CA, lg: LG, c: roles.c, n: N ?? null, cb: CB ?? null, gh: GH ?? null, hb: HB ?? null, g: roles.g ?? null, acidH: HP ?? null, acidO: HXID ?? null, baseO: base ? base.attach : null, nuAtom: nu ? nu.attach : null },
    hill: HILLS[humps] || HILLS[1],
    frames,
  };
}

