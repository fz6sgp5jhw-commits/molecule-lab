// 3D episode of an ALKENE ADDITION: hydroboration–oxidation first (BH₃·THF, then H₂O₂ / HO⁻). Same episode JSON as episode-core.js, so
// episode-player.js plays it unchanged. A plain ES module (browser, Web Worker, Node); episode-core.js hands additions to it.
//
// Where everything comes from (nothing is invented here):
//   * which face, which carbon gets B and which gets H, the product's 3D shape: addition.js (predictAddition; `p3` is the product placed on the
//     substrate's own conformer, `fresh` says which atoms are new). The atoms of the C=C and its neighbours do not move between the substrate and
//     the product shapes except by MMFF relaxation of the product.
//   * the story (frames, bonds, arrows, charges, hill stops, the words): the SAME template the 2D viewer plays (mech-templates.js → ADD_TEMPLATES.hydroboration),
//     so the 2D and 3D versions cannot disagree. This file only adds WHERE each atom is in each frame.
// Geometry rules (not per-reaction tuning): BH₃ comes in over the face the engine chose; the C–B bond forms along the face normal; HOO⁻ attacks along
// B's empty p orbital (perpendicular to the C–B–H plane); the carbon slides from B to O (retention: it keeps its three other bonds), then B is cut off.

import { Unsupported } from './episode-core.js';
import { ADD_TEMPLATES } from './mech-templates.js';
import { frameApplies, resolveFrame } from './mech-view.js';
import { density } from './density.js';
import { nameMolecule } from './namer.js';
import { kabsch } from './episode-core.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const round = (v) => Math.round(v * 1000) / 1000;
const anyPerp = (u) => unit(cross(u, Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
const pos = (m, a) => [m.getAtomX(a), m.getAtomY(a), m.getAtomZ(a)];
const sign = (s) => (s === '+' || s === 'δ+' ? 1 : s === '−' || s === 'δ−' ? -1 : 0);

const HILL2 = { d: 'M8,74 C30,74 40,18 60,18 C78,18 84,46 100,46 C116,46 122,22 140,22 C160,22 170,78 192,78', stops: { start: 8, up1: 40, ts1: 60, cation: 100, shiftTs: 100, cation2: 100, up2: 122, ts2: 140, end: 192 } };
const CAPTION = {
  hb_meet: 'Borane meets the C=C', hb_arrows: 'Two arrows, one step', hb_ts: 'Transition state: four-centre', hb_borane: 'Intermediate: an organoborane',
  hb_ox_meet: 'Hydroperoxide meets boron', hb_ox_attack: 'Oxygen attacks boron', hb_borate: 'A borate forms', hb_ox_shift: 'Transition state: carbon shifts to O',
  hb_borinate: 'Hydroxide leaves; C–O is made', hb_ox: 'Boron is cut off',
};
// how far the carbon skeleton has gone from the alkene shape to the (relaxed) product shape
const SKELETON = { hb_meet: 0, hb_arrows: 0, hb_ts: 0.5 }; // every later frame: 1

// bond lengths (Å)
const L = { CB: 1.58, BH: 1.19, CO: 1.43, OB: 1.37, OO: 1.46, OH: 0.97 };

function wordsOf(f, a, b, ids){ // the template's word for the bond between two role atoms, if it gave one
  for (const [key, word] of Object.entries(f.bonds || {})){
    const [r1, r2] = key.split('-');
    if ((ids[r1] === a && ids[r2] === b) || (ids[r1] === b && ids[r2] === a)) return word;
  }
  return undefined;
}

export async function buildAdditionEpisode(OCL, data, texts, mol0, r, res, opts, T){
  const M = OCL.Molecule;
  const a = res.addition;
  if (!a || a.template !== 'hydroboration') throw new Unsupported('3D for additions starts with hydroboration–oxidation; this addition has no 3D episode yet');
  const out = res.pathways.Addition;
  if (!out || !out.alkene) throw new Unsupported('engine: no C=C to animate');
  const want = opts.product ?? 'major';
  const prod = want === 'major' ? out.products[0] : typeof want === 'number' ? out.products[want] : out.products.find((p) => !want.idcode || p.idcode === want.idcode);
  if (!prod || !prod.p3 || !prod.fresh) throw new Unsupported('the engine has no 3D shape for this product');
  const tmpl = ADD_TEMPLATES.hydroboration.t;
  T('Shaping the product');

  // ---- 1. the molecules: substrate shape S (the conformer the engine used) and the relaxed product P, same atom order
  const P0 = prod.p3.getCompactCopy();
  P0.ensureHelperArrays(M.cHelperNeighbours);
  const nP = P0.getAllAtoms();
  const O = prod.fresh.heavy[0], HN = prod.fresh.h[0];
  if (P0.getAtomicNo(O) !== 8 || P0.getAtomicNo(HN) !== 1) throw new Error('episode-addition: the engine\'s new atoms are not where expected');
  const carA = prod.regio, [x0, y0] = out.alkene, carB = carA === x0 ? y0 : x0; // a: gets B (and ends up with OH); b: gets H
  const S = Array.from({ length: nP }, (_, k) => pos(P0, k)); // substrate positions (the new atoms' are where they would be placed)
  // the OH hydrogen (not in the engine's molecule: it is water's H that arrives in the last step)
  const OH = P0.addAtom(1); P0.addBond(O, OH);
  const Ocar = sub(S[O], S[carA]), N = unit(Ocar); // outward along the chosen face, at a
  const perp = anyPerp(N);
  P0.setAtomX(OH, S[O][0] + 0.97 * (0.33 * N[0] + 0.94 * perp[0])); P0.setAtomY(OH, S[O][1] + 0.97 * (0.33 * N[1] + 0.94 * perp[1])); P0.setAtomZ(OH, S[O][2] + 0.97 * (0.33 * N[2] + 0.94 * perp[2]));
  P0.setParitiesValid(0);
  P0.ensureHelperArrays(M.cHelperNeighbours);
  const relaxed = P0.getCompactCopy();
  try { new OCL.ForceFieldMMFF94(relaxed, 'MMFF94s+').minimise(); } catch (e) { /* keep the placed geometry if the force field can't take it */ }
  const rel = Array.from({ length: nP + 1 }, (_, k) => (k < relaxed.getAllAtoms() ? pos(relaxed, k) : S[k] || [0, 0, 0]));
  // which atoms are the substrate's (the same before and after, up to relaxation)
  const isNew = (k) => k === O || k === HN || k === OH;
  const shared = []; for (let k = 0; k < nP + 1; k++) if (!isNew(k) && k < nP) shared.push(k);
  const turn = kabsch(shared.map((k) => rel[k]), shared.map((k) => S[k]));
  const Pp = rel.map((p) => turn(p));
  const el = (k) => P0.getAtomLabel(k);

  // ---- 2. the atom table: the molecule's atoms, then the reagent pieces
  const atoms = Array.from({ length: nP + 1 }, (_, k) => ({ id: k, el: el(k), grp: isNew(k) ? 'new' : 'substrate', fc: P0.getAtomCharge(k) || 0 }));
  const idB = atoms.length; atoms.push({ id: idB, el: 'B', grp: 'reagent', fc: 0 });
  const idHb1 = atoms.length; atoms.push({ id: idHb1, el: 'H', grp: 'reagent', fc: 0 });
  const idHb2 = atoms.length; atoms.push({ id: idHb2, el: 'H', grp: 'reagent', fc: 0 });
  const idO3 = atoms.length; atoms.push({ id: idO3, el: 'O', grp: 'reagent', fc: 0 });
  const idH3 = atoms.length; atoms.push({ id: idH3, el: 'H', grp: 'reagent', fc: 0 });
  const ids = { a: carA, b: carB, e: idB, ex: HN, e2: O, e3: idO3 };
  const subBonds = [];
  for (let b = 0; b < P0.getAllBonds(); b++){
    const p = P0.getBondAtom(0, b), q = P0.getBondAtom(1, b);
    if (isNew(p) || isNew(q)) continue;
    subBonds.push({ a: p, b: q, order: P0.getBondOrder(b) });
  }
  const abBond = subBonds.find((b) => (b.a === carA && b.b === carB) || (b.a === carB && b.b === carA));
  if (abBond) abBond.order = 2; // the alkene, until the frame says otherwise

  // ---- 3. the frames of the story (the same as the 2D viewer's)
  const flags = {};
  const eframes = tmpl.frames.filter((f) => frameApplies(f, flags, false)).map((f) => resolveFrame(f, flags));
  const names = { sub: (await nameMolecule(OCL, mol0)).name || mol0.toSmiles(), prod: (await nameMolecule(OCL, prod.mol)).name || prod.smiles };
  const planeU = (() => { const v = sub(S[carB], S[carA]); return unit(sub(v, mul(N, dot(v, N)))); })(); // along a→b, in the plane of the ring face
  const planeW = unit(cross(N, planeU));
  // HOO⁻ comes in on the side of B's empty p orbital that is farther from the rest of the molecule
  const centre = (() => { let c = [0, 0, 0], n = 0; for (const k of shared){ c = add(c, S[k]); n++; } return mul(c, 1 / n); })();
  const Bfinal = add(Pp[O], mul(N, L.OB + 0.05)); // B once the carbon has moved off it (sits beyond the new O)
  const Bborane = add(Pp[carA], mul(N, L.CB));
  // How is the planar R–BH₂ turned about the C–B bond? Try every 15° and keep the turn that keeps both B–H, and the path of the incoming HOO⁻
  // along the empty p orbital (perpendicular to the BH₂ plane), farthest from the rest of the molecule. hu = in-plane axis, W = p-orbital axis (toward the open side).
  let hu = planeU, W = planeW;
  {
    const others = []; for (let k = 0; k < nP + 1; k++) if (k !== carA && k !== O) others.push(Pp[k]);
    const clear = (pt) => Math.min(...others.map((q) => len(sub(pt, q))));
    let best = -1;
    for (let deg = 0; deg < 180; deg += 15){
      const r = deg * Math.PI / 180, u = add(mul(planeU, Math.cos(r)), mul(planeW, Math.sin(r))), v = cross(N, u);
      const hs = [1, -1].map((s) => add(Bborane, mul(unit(add(mul(N, 0.5), mul(u, 0.866 * s))), L.BH)));
      for (const s of [1, -1]){
        const sc = Math.min(clear(hs[0]), clear(hs[1]), clear(add(Bborane, mul(v, 2.4 * s))) * 0.6 + 0.5, clear(add(Bborane, mul(v, 1.7 * s))) * 0.8 + 0.2);
        if (sc > best){ best = sc; hu = u; W = mul(v, s); }
      }
    }
  }
  const leaveDir = unit(add(add(mul(W, 0.4), mul(N, 0.55)), mul(hu, 0.6))); // where the O–OH group points

  const placeFrame = (key) => {
    const q = key in SKELETON ? SKELETON[key] : 1;
    const P = (k) => (isNew(k) ? Pp[k] : lerp(S[k], Pp[k], q));
    const A = P(carA), Bc = P(carB), mid = mul(add(A, Bc), 0.5);
    const pos_ = {};
    for (let k = 0; k < nP + 1; k++) pos_[k] = P(k);
    const vis = {};
    // defaults for pieces that a frame does not show (they are hidden, but every atom needs a position)
    pos_[idB] = Bborane; pos_[idHb1] = add(Bborane, mul(planeU, L.BH)); pos_[idHb2] = add(Bborane, mul(planeU, -L.BH));
    pos_[idO3] = add(Pp[O], mul(leaveDir, L.OO)); pos_[idH3] = add(pos_[idO3], mul(leaveDir, L.OH));
    const bor = (Bpos, hSpread) => {
      pos_[idB] = Bpos;
      return [idHb1, idHb2].map((h, i) => { const s = i ? -1 : 1; return (pos_[h] = add(Bpos, mul(unit(add(add(mul(planeU, -0.5 * hSpread[0]), mul(N, hSpread[1])), mul(planeW, s * 0.866 * hSpread[0]))), L.BH))); });
    };
    const flat = [1, 0], pyram = [1, 0.35];
    switch (key){
      case 'hb_meet': { const B0 = add(mid, mul(N, 3.4)); bor(B0, flat); pos_[HN] = add(B0, mul(planeU, 1.2)); break; }
      case 'hb_arrows': { const B0 = add(add(A, mul(N, 2.7)), mul(planeU, 0.45)); bor(B0, flat); pos_[HN] = add(B0, mul(planeU, 1.2)); break; }
      case 'hb_ts': { const B0 = add(A, mul(N, 2.05)); bor(B0, pyram); pos_[HN] = add(Bc, mul(N, 1.4)); break; }
      case 'hb_borane': case 'hb_ox_meet': case 'hb_ox_attack': case 'hb_borate': {
        // organoborane: B on a along the face normal, the two H in the plane (N, a→b): the empty p orbital points along ±W
        const Bp = Bborane;
        pos_[idB] = Bp;
        pos_[idHb1] = add(Bp, mul(unit(add(mul(N, 0.5), mul(hu, 0.866))), L.BH));
        pos_[idHb2] = add(Bp, mul(unit(add(mul(N, 0.5), mul(hu, -0.866))), L.BH));
        if (key === 'hb_borate'){ for (const h of [idHb1, idHb2]){ pos_[h] = add(pos_[h], mul(W, -0.3)); } }
        const d = key === 'hb_ox_meet' ? 2.9 : key === 'hb_ox_attack' ? 2.15 : L.OB + 0.13;
        pos_[O] = add(Bp, mul(W, d));
        pos_[idO3] = add(pos_[O], mul(leaveDir, L.OO));
        break;
      }
      case 'hb_ox_shift': {
        const t = 0.5, Bp = lerp(Bborane, Bfinal, 0.4);
        pos_[idB] = Bp;
        for (const [h, s] of [[idHb1, 1], [idHb2, -1]]) pos_[h] = add(Bp, mul(unit(add(add(mul(N, 0.55), mul(hu, 0.7 * s)), mul(W, -0.2))), L.BH));
        pos_[O] = lerp(add(Bborane, mul(W, L.OB + 0.13)), Pp[O], t);
        pos_[idO3] = add(pos_[O], mul(leaveDir, L.OO * 1.3));
        break;
      }
      case 'hb_borinate': {
        pos_[O] = Pp[O]; pos_[idB] = Bfinal;
        for (const [h, s] of [[idHb1, 1], [idHb2, -1]]) pos_[h] = add(Bfinal, mul(unit(add(add(mul(N, 0.55), mul(hu, 0.7 * s)), mul(W, -0.2))), L.BH));
        pos_[idO3] = add(pos_[O], mul(leaveDir, 3.1));
        break;
      }
      default: { pos_[O] = Pp[O]; pos_[idB] = add(Bfinal, mul(N, 2.4)); pos_[idHb1] = add(pos_[idB], [0.9, 0.3, 0]); pos_[idHb2] = add(pos_[idB], [-0.8, 0.6, 0]); pos_[idO3] = add(pos_[O], mul(leaveDir, 3.1)); }
    }
    pos_[idH3] = add(pos_[idO3], mul(unit(add(mul(leaveDir, 0.3), mul(anyPerp(leaveDir), 0.95))), L.OH));
    pos_[OH] = Pp[OH];
    return { pos: pos_, vis };
  };

  const rolesShown = (f) => new Set(f.show || []);
  const frames = [];
  const keyIdx = Math.max(0, eframes.findIndex((f) => f.text === 'hb_ts'));
  eframes.forEach((ef, i) => {
    const key = typeof ef.text === 'string' ? ef.text : '';
    const isResult = key === 'add_result';
    const { pos: P } = placeFrame(isResult ? 'hb_ox' : key);
    const shown = rolesShown(ef);
    const vis = new Array(atoms.length).fill(0);
    for (let k = 0; k < nP + 1; k++) vis[k] = !isNew(k) ? 1 : 0;
    const showRole = (role, list) => { if (shown.has(role)) for (const k of list) vis[k] = 1; };
    showRole('e', [idB, idHb1, idHb2]); showRole('ex', [HN]); showRole('e2', [O]); showRole('e3', [idO3, idH3]);
    if (key === 'hb_ox' || isResult) vis[OH] = 1;
    // charges and partial charges from the template's words
    const charge = new Map(), delta = new Map();
    for (const [role, c] of Object.entries(ef.charges || {})) if (ids[role] != null && c) charge.set(ids[role], sign(c));
    for (const [role, d] of Object.entries(ef.deltas || {})) if (ids[role] != null && d) delta.set(ids[role], sign(d));
    if (key === 'hb_borinate') charge.set(idO3, -1);
    // bonds
    const fromBond = new Set();
    for (const [from] of ef.arrows || []) if (from.includes('-') && !from.startsWith('lp:')){ const [r1, r2] = from.split('-'); if (ids[r1] != null && ids[r2] != null) fromBond.add([ids[r1], ids[r2]].sort((m, n) => m - n).join('-')); }
    const bonds = [], seen = new Set();
    const push = (p, q, order, state) => { const k = [p, q].sort((m, n) => m - n).join('-'); if (seen.has(k)) return; seen.add(k); bonds.push({ a: p, b: q, order, state }); };
    for (const b of subBonds){
      const word = wordsOf(ef, b.a, b.b, ids);
      let order = b.order, state = 'solid';
      if (word === 'single') order = 1; else if (word === 'pdouble'){ order = 2; state = 'forming'; } else if (word === 'partial') state = 'partial';
      if (state === 'solid' && fromBond.has([b.a, b.b].sort((m, n) => m - n).join('-'))) state = 'breaking';
      if (word === 'none') continue;
      push(b.a, b.b, order, state);
    }
    for (const [bk, word] of Object.entries(ef.bonds || {})){
      const [r1, r2] = bk.split('-');
      if (ids[r1] == null || ids[r2] == null || word === 'none') continue;
      const k = [ids[r1], ids[r2]].sort((m, n) => m - n).join('-');
      push(ids[r1], ids[r2], word === 'pdouble' ? 2 : 1, word === 'partial' ? 'partial' : word === 'pdouble' ? 'forming' : fromBond.has(k) ? 'breaking' : 'solid');
    }
    for (const [from, to] of ef.arrows || []){
      const fr = from.startsWith('lp:') ? from.slice(3) : from;
      if (fr.includes('-') || to.includes('-') || ids[fr] == null || ids[to] == null) continue;
      push(ids[fr], ids[to], 1, 'forming');
    }
    if (shown.has('e')){ push(idB, idHb1, 1, 'solid'); push(idB, idHb2, 1, 'solid'); }
    if (shown.has('e3')){ push(O, idO3, 1, key === 'hb_ox_shift' ? 'partial' : key === 'hb_borinate' ? 'none' : 'solid'); push(idO3, idH3, 1, 'solid'); }
    if (key === 'hb_ox') push(O, OH, 1, 'forming'); if (isResult) push(O, OH, 1, 'solid');
    const gB = bonds.filter((b) => vis[b.a] && vis[b.b] && b.state !== 'none');
    // electron density per visible atom
    const idx = new Map(), gAtoms = [];
    atoms.forEach((at, id) => { if (vis[id]){ idx.set(id, gAtoms.length); gAtoms.push({ el: at.el, charge: charge.get(id) || 0, delta: delta.get(id) || 0 }); } });
    const ST = { solid: 'full', breaking: 'breaking', forming: 'forming', partial: 'partial' };
    const dens = density({ atoms: gAtoms, bonds: gB.map((b) => ({ a: idx.get(b.a), b: idx.get(b.b), order: b.order, state: b.order === 2 && b.state === 'forming' ? 'pdouble' : ST[b.state] || 'full' })) });
    // curved arrows (pairs), bent away from the molecule's centre
    const anchor = (spec, towardSpec) => {
      if (spec.startsWith('lp:')){ const id = ids[spec.slice(3)]; const tgt = towardSpec && !towardSpec.includes('-') ? ids[towardSpec] : null; return { p: add(P[id], mul(tgt != null ? unit(sub(P[tgt], P[id])) : [0, 0, 1], 0.8)), ref: { lp: id } }; }
      if (spec.includes('-')){ const [r1, r2] = spec.split('-'); if (ids[r1] == null || ids[r2] == null) return null; return { p: mul(add(P[ids[r1]], P[ids[r2]]), 0.5), ref: { bond: [ids[r1], ids[r2]] } }; }
      return ids[spec] == null ? null : { p: P[ids[spec]], ref: { atom: ids[spec] } };
    };
    const cen = (() => { let c = [0, 0, 0], n = 0; atoms.forEach((_, id) => { if (vis[id]){ c = add(c, P[id]); n++; } }); return mul(c, 1 / (n || 1)); })();
    const arrows = [];
    for (const [from, to] of ef.arrows || []){
      const p0 = anchor(from, to), p1 = anchor(to);
      if (!p0 || !p1) continue;
      const mid = mul(add(p0.p, p1.p), 0.5), chord = sub(p1.p, p0.p);
      let o = sub(mid, cen); o = sub(o, mul(unit(chord), dot(o, unit(chord))));
      if (len(o) < 0.2) o = anyPerp(unit(chord));
      const bend = add(mid, mul(unit(o), Math.max(1.8, 0.7 * len(chord))));
      const meaning = key === 'hb_ox_shift' && from === 'a-e' ? { meaning: 'shift', label: 'C moves from B to O' }
        : key === 'hb_ox_shift' ? { meaning: 'break', label: 'O–O breaks' }
        : from.startsWith('lp:') ? { meaning: 'forms', label: 'O attacks B' }
        : from === 'a-b' ? { meaning: 'forms', label: 'π electrons go to B' } : { meaning: 'forms', label: 'B–H electrons go to C' };
      arrows.push({ from: p0.ref, to: p1.ref, kind: 'pair', meaning: meaning.meaning, label: meaning.label, pts: [p0.p, bend, p1.p].map((pt) => pt.map(round)) });
    }
    // plain-word labels on the atoms that matter
    const tags = [], tag = (id, text, role) => { if (vis[id] && !tags.some((t) => t.id === id)) tags.push({ id, text, role: role || '' }); };
    if (['hb_meet', 'hb_arrows', 'hb_ts'].includes(key)){ tag(idB, 'B: electrophile (empty p orbital)', 'forms'); tag(HN, 'H that moves to the other carbon', 'forms'); }
    if (key === 'hb_borane') tag(idB, 'B: empty p orbital', '');
    if (['hb_ox_meet', 'hb_ox_attack'].includes(key)){ tag(O, 'incoming HOO⁻ (O)', 'forms'); tag(idB, 'B: empty p orbital', ''); }
    if (key === 'hb_borate') tag(idB, 'borate: B has four bonds', '');
    if (key === 'hb_ox_shift'){ tag(carA, 'carbon moving from B to O', 'shift'); tag(idO3, 'leaving HO⁻', 'break'); }
    if (key === 'hb_borinate') tag(idO3, 'HO⁻ has left', 'break');
    const focusIds = new Set();
    for (const ar of arrows) for (const x of [ar.from, ar.to]){ if (x.atom != null) focusIds.add(x.atom); if (x.lp != null) focusIds.add(x.lp); if (x.bond) x.bond.forEach((b) => focusIds.add(b)); }
    for (const b of gB) if (b.state !== 'solid'){ focusIds.add(b.a); focusIds.add(b.b); }
    if (!focusIds.size){ focusIds.add(carA); focusIds.add(carB); if (vis[idB]) focusIds.add(idB); }
    const caption = isResult ? `Product: ${names.prod}` : CAPTION[key] || key;
    const say = (texts.frames[key] ? texts.frames[key].text : key).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (mm, t, l) => l || t);
    frames.push({
      n: i + 1, text: key, caption, say, hill: ef.hill, ts: !!ef.ts, key: i === keyIdx, result: !!ef.result,
      atoms: atoms.map((at, id) => {
        const d = idx.has(id) ? dens.atoms[idx.get(id)] : { score: 0, level: 'neutral' };
        return { x: round(P[id][0]), y: round(P[id][1]), z: round(P[id][2]), charge: charge.get(id) || 0, delta: delta.get(id) || 0, density: round(d.score), level: d.level, vis: vis[id] };
      }),
      bonds: gB, arrows, focus: [...focusIds].filter((id) => vis[id]), tags,
    });
  });

  return {
    id: opts.id || 'episode',
    title: opts.title || `${mol0.toSmiles()} + hydroboration–oxidation`,
    summary: `${names.sub} + BH₃·THF, then H₂O₂ / HO⁻ → ${names.prod} (hydroboration–oxidation: anti-Markovnikov, syn)${prod.stereo === 'racemic' ? '; one enantiomer is shown, the other forms equally' : ''}`,
    smiles: mol0.toIsomericSmiles(), substrateSmiles: mol0.toIsomericSmiles(),
    reagent: 'BH₃·THF; H₂O₂, HO⁻',
    product: { smiles: prod.smiles, idcode: prod.idcode, name: names.prod, rank: prod.rank || 'major', via: prod.via || '' },
    engine: { pathway: 'Addition', template: 'hydroboration', face: prod.face, humps: 2 },
    atoms, roles: { a: carA, b: carB, boron: idB, newO: O, newH: HN },
    hill: HILL2,
    frames,
  };
}
