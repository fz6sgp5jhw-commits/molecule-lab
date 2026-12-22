// Ch 9 and Ch 11: alkynes, conjugated dienes and the Diels–Alder reaction.
// Same contract as addition.js: rows in data/additions.json (sub: alkyne | dihalide | alkynehalide | diene | dapair)
// say what happens; this file builds the products by graph edits (reactivity.js buildProduct) and reads stereo from
// OpenChemLib (E/Z from the product's own drawing, Diels–Alder faces from a 3D conformer). Same result shape as
// predict(): one "Addition" lamp, res.addition = the row's classification, res.subMol = the prepared substrate.
// A case the rows or builders don't cover returns { notCovered }, never a guess.
//
// predictPi(OCL, mol, r, opts, data, snePredict) → a predict()-shaped result, or null when this isn't one of these cases.
// snePredict: predict() itself, passed in (no circular import), for the acetylide + alkyl halide step (SN2 or E2).

import { buildProduct, bondBetween, cationPathways } from './reactivity.js';
import { alkeneBonds, lookupAddition } from './addition.js';

const HAL = { 17: 'Cl', 35: 'Br', 53: 'I' };
const carbonCount = (m, a) => { let n = 0; for (let i = 0; i < m.getConnAtoms(a); i++) if (m.getAtomicNo(m.getConnAtom(a, i)) === 6) n++; return n; };
const heavyNbrs = (m, a, not = []) => { const l = []; for (let i = 0; i < m.getConnAtoms(a); i++){ const x = m.getConnAtom(a, i); if (!not.includes(x)) l.push(x); } return l; };
function product(mol, extra){ return { mol, idcode: mol.getIDCode(), smiles: mol.toIsomericSmiles(), ...extra }; }
function rankProducts(list){
  const seen = new Set(), uniq = [];
  list.sort((a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i] - a.key[i]; return 0; });
  for (const p of list){ if (seen.has(p.idcode)) continue; seen.add(p.idcode); uniq.push(p); }
  const same = (a, b) => a.key.every((v, i) => v === b.key[i]);
  uniq.forEach((p, i) => { p.rank = i === 0 ? (uniq[1] && same(uniq[0], uniq[1]) ? 'competing' : 'major') : same(p, uniq[0]) ? 'competing' : 'minor'; p.order = i + 1; });
  return uniq;
}
// same side of the A=B bond in a molecule's own 2D drawing (coordinates follow the bond's parity)
export function sameSide(m, A, B, x, y){
  const ax = m.getAtomX(A), ay = m.getAtomY(A), bx = m.getAtomX(B), by = m.getAtomY(B);
  const side = (i) => Math.sign((bx - ax) * (m.getAtomY(i) - ay) - (by - ay) * (m.getAtomX(i) - ax));
  return side(x) * side(y) > 0;
}
const flatId = (OCL, mol) => OCL.CanonizerUtil.getIDCode(mol, OCL.CanonizerUtil.NOSTEREO);
function fragmentsOf(m){
  const n = m.getAtoms(), of = new Array(n).fill(-1), list = [];
  for (let s = 0; s < n; s++){
    if (of[s] >= 0) continue;
    const f = [s]; of[s] = list.length;
    for (let k = 0; k < f.length; k++) for (let i = 0; i < m.getConnAtoms(f[k]); i++){ const x = m.getConnAtom(f[k], i); if (of[x] < 0){ of[x] = list.length; f.push(x); } }
    list.push(f);
  }
  return { list, of };
}
// conjugated C=C–C=C: [c1, c2, c3, c4] (c1=c2, c2–c3 single, c3=c4), each found once
function dienesOf(m, cc){
  const out = [];
  for (let i = 0; i < cc.length; i++) for (let j = i + 1; j < cc.length; j++){
    for (const [c1, c2] of [cc[i], [cc[i][1], cc[i][0]]]) for (const [c4, c3] of [cc[j], [cc[j][1], cc[j][0]]]){
      const b = m.getBond(c2, c3);
      if (b >= 0 && m.getBondOrder(b) === 1) out.push([c1, c2, c3, c4]);
    }
  }
  return out;
}
// halogens on sp³ carbons: [{ x, c }]
function halidesOf(m){
  const l = [];
  for (let a = 0; a < m.getAtoms(); a++){
    if (!HAL[m.getAtomicNo(a)] || m.getConnAtoms(a) !== 1) continue;
    const c = m.getConnAtom(a, 0);
    if (m.getAtomicNo(c) === 6 && m.getAtomPi(c) === 0 && !m.isAromaticAtom(c)) l.push({ x: a, c });
  }
  return l;
}
// E or Z: build the product with each bond parity and keep the one where gx (on A) and gy (on B) are cis / trans
function ezPick(OCL, m, ops, A, B, gx, gy, want){
  for (const p of [1, 2]){
    const b = buildProduct(OCL, m, { ...ops, bondParity: [{ a: A, b: B, p }] });
    if (sameSide(b.mol, b.map[A], b.map[B], b.map[gx], b.map[gy]) === (want === 'cis')) return b;
  }
  return null;
}
const otherHeavy = (m, a, not) => heavyNbrs(m, a, [not])[0];

function base(facts){ return { kind: 'addition', lamps: {}, reasons: [], pathways: {}, warnings: [], flags: [], path: [], facts }; }

// ---------- which case is this? ----------
function classify(OCL, m, r){
  const { cc, yne } = alkeneBonds(OCL, m);
  const fr = fragmentsOf(m);
  const act = r.add;
  if (fr.list.length === 2){
    const parts = fr.list.map((f) => ({ atoms: f, cc: cc.filter(([x]) => fr.of[x] === fr.list.indexOf(f)), yne: yne.filter(([x]) => fr.of[x] === fr.list.indexOf(f)) }));
    // alkyne + alkyl halide (the acetylide alkylation)
    const al = parts.findIndex((p) => p.yne.length === 1 && !p.cc.length);
    if (al >= 0 && act === 'NaNH2'){
      const hx = parts[1 - al];
      const hal = halidesOf(m).filter((h) => hx.atoms.includes(h.x));
      return { sub: 'alkynehalide', cc, yne, fr, alkyne: parts[al], halide: hx, hal };
    }
    // diene + dienophile
    const dn = parts.map((p) => dienesOf(m, p.cc));
    const di = dn.findIndex((d) => d.length === 1);
    if (di >= 0 && !dn[1 - di].length){
      const phile = parts[1 - di];
      if (phile.cc.length + phile.yne.length === 1) return { sub: 'dapair', cc, yne, fr, diene: dn[di][0], phile, dieneAtoms: parts[di].atoms };
    }
    return { sub: 'pair', cc, yne, fr };
  }
  if (fr.list.length > 2) return { sub: 'many', cc, yne, fr };
  if (yne.length) return { sub: 'alkyne', cc, yne, fr };
  const dn = dienesOf(m, cc);
  if (dn.length && (act === 'HX' || act === 'DA')) return { sub: 'diene', cc, yne, fr, dienes: dn };
  if (act === 'NaNH2' && !cc.length){
    const hal = halidesOf(m);
    if (hal.length === 2) return { sub: 'dihalide', cc, yne, fr, hal };
  }
  return { sub: cc.length ? 'alkene' : 'other', cc, yne, fr };
}

// Two molecules drawn together: can they react with each other here? 'dapair' (diene + dienophile, with heat),
// 'alkynehalide' (terminal or internal alkyne + alkyl halide, with NaNH₂), or null. The Lab asks before it offers a prediction.
export function pairReaction(OCL, mol){
  const m = mol.getCompactCopy();
  m.removeExplicitHydrogens();
  m.ensureHelperArrays(OCL.Molecule.cHelperRings);
  const kind = (add) => classify(OCL, m, { add }).sub;
  if (kind('DA') === 'dapair') return 'dapair';
  if (kind('NaNH2') === 'alkynehalide') return 'alkynehalide';
  return null;
}

const OUR_ACTS = new Set(['NaNH2', 'DA', 'HgH3O', 'H2lindlar', 'NaNH3', 'O3water']);
export function predictPi(OCL, mol, r, opts = {}, data, snePredict){
  if (!r || !data.additions) return null;
  const M = OCL.Molecule;
  const m = mol.getCompactCopy();
  m.removeExplicitHydrogens();
  m.ensureHelperArrays(M.cHelperRings);
  const k = classify(OCL, m, r);
  const mine = ['alkyne', 'alkynehalide', 'dapair', 'diene', 'dihalide'].includes(k.sub) || OUR_ACTS.has(r.add);
  if (!mine) return null;
  if (k.sub === 'alkyne' && (k.yne.length > 1 || k.cc.length) && r.add !== 'DA') return { ...base({ sub: 'alkyne' }), notCovered: k.yne.length > 1 ? 'several_alkynes' : 'alkyne_and_alkene' };
  const [x0, y0] = k.yne[0] || [];
  const terminal = k.sub === 'alkyne' && (m.getAllHydrogens(x0) > 0 || m.getAllHydrogens(y0) > 0);
  const eq = opts.eq || (r.add === 'NaNH2' ? 3 : 1);
  const facts = { sub: k.sub, act: r.add, x: r.x, terminal, eq, eq2: eq >= 2, heat: !!opts.heat, cold: !!opts.cold, light: !!(r.light || opts.light), peroxide: !!(r.peroxide || opts.peroxide), water: !!r.water, workup: !!r.workup };
  const res = base(facts);
  const row = lookupAddition(data.additions, facts);
  if (!row) return k.sub === 'alkene' || k.sub === 'other' ? null : { ...res, notCovered: 'no_rule' };
  if (row.notCovered) return { ...res, notCovered: row.notCovered };
  const t = row.then;
  if (t.build === 'alkylation') return alkylation(OCL, m, k, r, res, t, data, snePredict);
  res.addition = { row: row.id, intermediate: t.intermediate, regio: t.regio, stereo: t.stereo, shifts: false, stereospecific: t.stereospecific, adds: t.adds, template: t.template, tags: [...(row.tags || t.tags || [])], eq };
  res.path = [
    { step: 'substrate', text: { alkyne: terminal ? 'terminal alkyne (C≡C–H)' : 'internal alkyne (C≡C)', dihalide: 'dihalide (two halogens on sp³ carbons)', diene: 'conjugated diene (C=C–C=C)', dapair: 'a diene and a dienophile' }[k.sub] || k.sub },
    { step: 'reagent', text: `${r.label}${eq > 1 && r.add !== 'NaNH2' ? ` (${eq} equivalents)` : ''}` },
    { step: 'conditions', text: [(facts.heat || r.add === 'DA') && 'heat', facts.cold && 'cold', facts.light && 'light'].filter(Boolean).join(', ') || 'no heat or light' },
  ];
  const out = { lamp: 'major', stereospecific: t.stereospecific === 'Y', products: [], notes: [] };
  let stop = null;
  const B = BUILD[t.build];
  if (!B) return { ...res, notCovered: 'addition_not_yet' };
  stop = B(OCL, m, k, r, t, out, facts);
  if (stop) return { ...res, notCovered: stop };
  if (!out.products.length) return { ...res, notCovered: 'no_rule' };
  res.reasons.push(...(t.reasons || []));
  for (const n of out.notes) if (!res.reasons.includes(n)) res.reasons.push(n);
  res.subMol = out.subMol || m;
  out.alkenes = 1;
  res.pathways.Addition = out;
  res.lamps.Addition = 'major';
  return res;
}

// ---------- alkynes ----------
const X1 = (sym) => ({ smiles: sym, atom: 0 });
const O2 = { smiles: 'O', atom: 0, order: 2 }, OH = { smiles: 'O', atom: 0 };
// the C≡C carbon that gets H (fewer carbons on it) and the one that gets X / OH; equal → both orientations
function orientations(m, x, y, lessGetsH = true){
  const cx = carbonCount(m, x), cy = carbonCount(m, y);
  if (cx === cy) return [[x, y], [y, x]];
  const [less, more] = cx < cy ? [x, y] : [y, x];
  return lessGetsH ? [[less, more]] : [[more, less]];
}
function tieNote(list, out, note){ if (new Set(list.map((p) => p.idcode)).size > 1) out.notes.push(note); }

const BUILD = {
  // NaNH₂ on a terminal alkyne: the acetylide (acid–base)
  acetylide(OCL, m, k, r, t, out){
    const [x, y] = k.yne[0];
    const term = m.getAllHydrogens(x) > 0 ? x : y;
    const c = m.getCompactCopy(); c.setAtomCharge(term, -1); c.ensureHelperArrays(OCL.Molecule.cHelperCIP);
    out.products = rankProducts([product(c, { key: [1], via: 'NH₂⁻ takes the terminal H (pKa 25 → NH₃, pKa 35)', centre: term, stereo: null })]);
    out.alkene = [term, term === x ? y : x];
  },
  // HX, 1 or 2 equivalents: H to the carbon with more H's, X to the other (Markovnikov); 2 eq → both X on that carbon
  alkyneHX(OCL, m, k, r, t, out, f){
    const [x, y] = k.yne[0], X = X1(r.x || 'Br');
    const list = [];
    for (const [a, b] of orientations(m, x, y)){
      const ops = f.eq >= 2 ? { setOrder: [[a, b, 1]], attach: [{ to: b, frag: X }, { to: b, frag: X }] } : { setOrder: [[a, b, 2]], attach: [{ to: b, frag: X }] };
      const p = buildProduct(OCL, m, ops);
      const ez = f.eq < 2 && heavyNbrs(m, a, [b]).length > 0;
      list.push(product(p.mol, { key: [1], via: f.eq >= 2 ? 'both X on the same carbon (geminal)' : 'H to the carbon with more H, X to the other', protonated: a, centre: b, stereo: ez ? 'ez' : null }));
    }
    out.products = rankProducts(list);
    tieNote(out.products, out, 'alkyne_hx_tie');
    if (out.products.some((p) => p.stereo === 'ez')) out.notes.push('alkyne_hx_ez');
    out.alkene = [out.products[0].protonated, out.products[0].centre];
  },
  // X₂: 1 eq → the two X's anti (trans on the new C=C); 2 eq → a tetrahalide
  alkyneX2(OCL, m, k, r, t, out, f){
    const [x, y] = k.yne[0], X = X1(r.x || 'Br'), n0 = m.getAllAtoms();
    let p;
    if (f.eq >= 2) p = buildProduct(OCL, m, { setOrder: [[x, y, 1]], attach: [{ to: x, frag: X }, { to: x, frag: X }, { to: y, frag: X }, { to: y, frag: X }] });
    else p = ezPick(OCL, m, { setOrder: [[x, y, 2]], attach: [{ to: x, frag: X }, { to: y, frag: X }] }, x, y, n0, n0 + 1, 'trans');
    if (!p) return 'no_rule';
    out.products = rankProducts([product(p.mol, { key: [1], via: f.eq >= 2 ? 'two X on each carbon' : 'bridged halonium ion, opened from the back (anti)', attack: y, centre: y, stereo: f.eq >= 2 ? null : 'transX' })]);
    out.alkene = [x, y];
  },
  // H₂O, H₂SO₄, HgSO₄: Markovnikov enol → ketone
  alkyneHydration(OCL, m, k, r, t, out){
    const [x, y] = k.yne[0];
    const list = orientations(m, x, y).map(([a, b]) => product(buildProduct(OCL, m, { setOrder: [[a, b, 1]], attach: [{ to: b, frag: O2 }] }).mol,
      { key: [1], via: 'OH to the more substituted carbon (enol), then the enol becomes the ketone', protonated: a, centre: b, stereo: null }));
    out.products = rankProducts(list);
    tieNote(out.products, out, 'alkyne_two_ketones');
    out.alkene = [out.products[0].protonated, out.products[0].centre];
  },
  // borane, then H₂O₂/HO⁻: anti-Markovnikov enol → aldehyde (terminal) or ketone
  alkyneHydroboration(OCL, m, k, r, t, out){
    const [x, y] = k.yne[0];
    const list = orientations(m, x, y, false).map(([a, b]) => product(buildProduct(OCL, m, { setOrder: [[a, b, 1]], attach: [{ to: b, frag: O2 }] }).mol,
      { key: [1], via: 'B (then OH) to the less substituted carbon, then the enol becomes the C=O', regio: b, protonated: a, centre: b, stereo: null }));
    out.products = rankProducts(list);
    tieNote(out.products, out, 'alkyne_two_ketones');
    out.alkene = [out.products[0].regio, out.products[0].protonated];
  },
  // H₂, Lindlar: syn, cis alkene. Na or Li, NH₃(l): trans alkene. H₂, Pd: alkane.
  alkyneReduce(OCL, m, k, r, t, out){
    const [x, y] = k.yne[0];
    let p, stereo = null;
    if (t.to === 'alkane') p = buildProduct(OCL, m, { setOrder: [[x, y, 1]] });
    else {
      const gx = otherHeavy(m, x, y), gy = otherHeavy(m, y, x);
      if (gx != null && gy != null){ p = ezPick(OCL, m, { setOrder: [[x, y, 2]] }, x, y, gx, gy, t.to); stereo = t.to === 'cis' ? 'cisAlkene' : 'transAlkene'; }
      else p = buildProduct(OCL, m, { setOrder: [[x, y, 2]] });
    }
    if (!p) return 'no_rule';
    out.products = rankProducts([product(p.mol, { key: [1], via: { cis: 'both H from the metal surface (syn): cis', trans: 'one electron at a time; the R groups settle far apart: trans', alkane: 'two H₂ add: the alkane' }[t.to], stereo })]);
    out.alkene = [x, y];
  },
  // O₃: the C≡C is cut and each carbon becomes COOH (internal alkynes only: the terminal carbon is a doubt in the course)
  alkyneOzonolysis(OCL, m, k, r, t, out){
    const [x, y] = k.yne[0];
    const p = buildProduct(OCL, m, { removeBonds: [[x, y]], attach: [{ to: x, frag: O2 }, { to: x, frag: OH }, { to: y, frag: O2 }, { to: y, frag: OH }] });
    const seen = new Set(), list = [];
    for (const f of p.mol.getFragments()){
      f.ensureHelperArrays(OCL.Molecule.cHelperCIP);
      const q = product(f, { via: 'C≡C cut, each carbon → COOH', coproduct: true, stereo: null });
      if (seen.has(q.idcode)) continue;
      seen.add(q.idcode); list.push(q);
    }
    list.sort((a, b) => b.mol.getAtoms() - a.mol.getAtoms());
    list.forEach((q, i) => { q.rank = 'major'; q.order = i + 1; });
    out.products = list;
    out.alkene = [x, y];
  },
  // 2 or 3 NaNH₂ on a geminal or vicinal dihalide: two E2 steps make the C≡C; a terminal alkyne then loses its H
  // to the third NaNH₂ (the acetylide), and water puts it back
  doubleElim(OCL, m, k, r, t, out, f){
    const [h1, h2] = k.hal;
    let a, b, steps;
    const H = (q) => m.getAllHydrogens(q);
    if (h1.c === h2.c){ // geminal: the C≡C forms to a neighbour with two H's
      const c = h1.c, ns = heavyNbrs(m, c).filter((n) => m.getAtomicNo(n) === 6 && H(n) >= 2 && m.getAtomPi(n) === 0);
      if (!ns.length) return 'double_elim_no_h';
      if (ns.length > 1) return 'double_elim_two_ways';
      a = c; b = ns[0];
      steps = { h1: b, c1: c, x1: h1.x, h2: b, c2: c, x2: h2.x };
    } else if (m.getBond(h1.c, h2.c) >= 0){ // vicinal
      if (!H(h1.c) || !H(h2.c)) return 'double_elim_no_h';
      const [p, q] = H(h1.c) >= H(h2.c) ? [h1, h2] : [h2, h1]; // E2 #1 takes H from the carbon with more H's
      a = p.c; b = q.c;
      steps = { h1: p.c, c1: q.c, x1: q.x, h2: q.c, c2: p.c, x2: p.x };
    } else return 'double_elim_not_gem_vic';
    const pr = buildProduct(OCL, m, { setOrder: [[a, b, 3]], del: [h1.x, h2.x] });
    const pm = pr.mol;
    const term = [a, b].find((q) => pm.getAllHydrogens(pr.map[q]) > 0);
    let mol = pm;
    if (term != null && !f.workup){ mol = pm.getCompactCopy(); mol.setAtomCharge(pr.map[term], -1); mol.ensureHelperArrays(OCL.Molecule.cHelperCIP); out.notes.push('needs_water_workup'); }
    if (term != null && f.eq < 3) out.notes.push('third_equivalent');
    if (term == null) out.notes.push('internal_alkyne_elim');
    out.products = rankProducts([product(mol, { key: [1], via: 'two E2 eliminations' + (term != null ? ', then the terminal H is taken and given back by water' : ''), stereo: null })]);
    out.elim = { ...steps, a, b, t: term ?? null };
    out.alkene = [a, b];
  },
  // HX on a conjugated diene: H⁺ to an end carbon → allylic cation (C2 ↔ C4) → X at C2 (1,2) or C4 (1,4)
  dieneHX(OCL, m, k, r, t, out, f){
    if (k.dienes.length > 1 || k.cc.length > 2) return 'several_alkenes';
    const [c1, c2, c3, c4] = k.dienes[0];
    for (const q of [c1, c2, c3, c4]) for (const n of heavyNbrs(m, q)) if (m.getAtomicNo(n) !== 6) return 'addition_alkene_type';
    const X = X1(r.x || 'Br'), ANCHOR = 54, M = OCL.Molecule;
    // protonate an end: [end, its partner (the cation), the other C=C (middle, far end)]
    const opts = [[c1, c2, c3, c4], [c4, c3, c2, c1]].map(([e, p, mid, far]) => {
      const sc = (q) => carbonCount(m, q);
      return { e, p, mid, far, key: [sc(p) + 1, sc(far)] };
    });
    const best = opts.reduce((u, o) => (o.key[0] > u.key[0] || (o.key[0] === u.key[0] && o.key[1] > u.key[1]) ? o : u), opts[0]);
    const chosen = opts.filter((o) => o.key[0] === best.key[0] && o.key[1] === best.key[1]);
    const list = [];
    for (const o of chosen){
      // the protonated diene with a dummy leaving group on the cation carbon, so cationPathways can give the allylic form
      const c = m.getCompactCopy();
      c.setBondType(bondBetween(c, o.e, o.p), M.cBondTypeSingle);
      const xe = c.addAtom(ANCHOR); c.setBondType(c.addBond(o.p, xe), M.cBondTypeSingle); c.ensureHelperArrays(M.cHelperRings);
      const cp = cationPathways(OCL, c, { ca: o.p, lgAtom: xe, lgAtoms: [xe] });
      for (const pw of cp.pathways.filter((q) => !q.shift || q.shift === 'allylic')){
        const b = buildProduct(OCL, c, { del: [xe], ...pw.ops, attach: [{ to: pw.centre, frag: X }] });
        const far = pw.shift === 'allylic';
        // stability of the product's C=C: carbons on its two ends (the 1,4 C=C sits between the old middle carbons)
        const [u, v] = far ? [o.p, o.mid] : [o.mid, o.far];
        const subs = heavyNbrs(b.mol, b.map[u], [b.map[v]]).length + heavyNbrs(b.mol, b.map[v], [b.map[u]]).length;
        let mol = b.mol, stereo = null;
        const nb = bondBetween(mol, b.map[u], b.map[v]);
        mol.ensureHelperArrays(M.cHelperCIP);
        if (far && nb >= 0 && !mol.isRingBond(nb) && mol.getBondParity(nb) !== M.cBondParityNone) stereo = 'ez';
        else { let n = 0, fresh = 0; for (let q = 0; q < mol.getAtoms(); q++) if (mol.isAtomStereoCenter(q)){ n++; if (q === b.map[pw.centre]) fresh++; } if (fresh) stereo = n === 1 ? 'racemic' : 'mixture'; }
        list.push({ mol, far, subs, o, centre: pw.centre, stereo });
      }
    }
    const kinetic = (p) => (p.far ? 0 : 1), thermo = (p) => p.subs * 2 + (p.far ? 1 : 0);
    const prods = list.map((p) => product(p.mol, { key: [f.cold ? kinetic(p) : f.heat ? thermo(p) : 0], via: p.far ? '1,4-addition: X on the far end, the C=C moves' : '1,2-addition: X next to the new H',
      protonated: p.o.e, cation: p.o.p, middle: p.o.mid, far: p.o.far, centre: p.centre, addFar: p.far, stereo: p.stereo }));
    out.products = rankProducts(prods);
    out.notes.push(f.cold ? 'diene_cold' : f.heat ? 'diene_warm' : 'diene_no_temp');
    if (out.products.some((p) => p.stereo === 'ez')) out.notes.push('nbs_ez');
    out.alkene = [best.e, best.p];
  },
  dielsAlder,
};

// ---------- acetylide + alkyl halide: NaNH₂ makes the acetylide, which then does SN2 (methyl, 1°) or E2 (2°, 3°) ----------
function alkylation(OCL, m, k, r, res, t, data, snePredict){
  const M = OCL.Molecule;
  const [x, y] = k.alkyne.yne[0];
  const term = m.getAllHydrogens(x) > 0 ? x : m.getAllHydrogens(y) > 0 ? y : null;
  if (term == null) return { ...res, notCovered: 'nanh2_internal' };
  if (k.hal.length !== 1) return { ...res, notCovered: 'alkylation_one_halide' };
  const keep = (atoms) => { const c = m.getCompactCopy(); const drop = []; for (let a = 0; a < c.getAllAtoms(); a++) if (!atoms.includes(a)) drop.push(a); c.deleteAtoms(drop); c.ensureHelperArrays(M.cHelperRings); return c; };
  const alk = keep(k.alkyne.atoms), hal = keep(k.halide.atoms);
  const tNew = k.alkyne.atoms.slice().sort((a, b) => a - b).indexOf(term);
  const ion = alk.getCompactCopy(); ion.setAtomCharge(tNew, -1);
  const species = alk.getAtoms() === 2 ? 'HC≡C⁻' : 'RC≡C⁻';
  const acetylide = { id: 'acetylide', label: `${species} (from NaNH₂)`, species, box: 'nucbase', nu: { mol: alk, atom: tNew }, smiles: [ion.toIsomericSmiles()], solvent: 'THF' };
  const out = snePredict(OCL, hal, acetylide, { solvent: 'THF' }, data);
  out.input = hal; out.reagent = acetylide;
  out.reasons = [...(t.reasons || []), ...(out.reasons || [])];
  out.intro = ['First NaNH₂ takes the alkyne’s terminal H (pKa 25; the NH₃ it becomes has pKa 35), so the acetylide forms completely. The acetylide is now the reagent: a strong nucleophile and a strong base.'];
  return out;
}

// ---------- Diels–Alder ----------
function isEWG(m, s){
  if (m.getAtomicNo(s) !== 6) return false;
  for (let i = 0; i < m.getConnAtoms(s); i++){ const z = m.getAtomicNo(m.getConnAtom(s, i)); if ((z === 8 || z === 7) && m.getConnBondOrder(s, i) >= 2) return true; }
  return false;
}
function ringNormal(P, ring){
  const n = [0, 0, 0];
  ring.forEach((a, i) => { const p = P(a), q = P(ring[(i + 1) % ring.length]); n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); });
  return n;
}
function withParities(OCL, mol, list){
  const M = OCL.Molecule, c = mol.getCompactCopy();
  c.ensureHelperArrays(M.cHelperParities);
  for (const [a, p] of list) c.setAtomParity(a, p, false);
  c.setParitiesValid(0); c.inventCoordinates(); c.setStereoBondsFromParity();
  const out = M.fromMolfile(c.toMolfile()); out.ensureHelperArrays(M.cHelperCIP);
  return out;
}
function dielsAlder(OCL, m, k, r, t, out){
  const M = OCL.Molecule;
  const [d1, d2, d3, d4] = k.diene;
  const fb = k.phile.cc[0] || k.phile.yne[0];
  const yneDP = !k.phile.cc.length;
  // the diene must reach the s-cis U: a ring bond in the middle is fine only when the whole diene is in that ring,
  // or both ends are outside it (locked s-cis); otherwise it is held s-trans
  const mb = bondBetween(m, d2, d3);
  if (m.isRingBond(mb)){
    const rs = m.getRingSet(); let ok = !m.isRingAtom(d1) && !m.isRingAtom(d4);
    for (let i = 0; i < rs.getSize(); i++){ const ra = rs.getRingAtoms(i); if ([d1, d2, d3, d4].every((a) => ra.includes(a))) ok = true; }
    if (!ok) return 'da_s_trans_locked';
  }
  for (const q of [d1, d2, d3, d4]) for (const n of heavyNbrs(m, q)) if (m.getAtomicNo(n) !== 6) return 'da_hetero_diene';
  const unknown = (A, B) => { const b = bondBetween(m, A, B); return !m.isRingBond(b) && m.getBondParity(b) === M.cBondParityUnknown; };
  // the diene's end groups: out (trans to the middle carbon) or in (cis to it, pointing into the U)
  const ends = [[d1, d2, d3], [d4, d3, d2]].map(([e, n, mid]) => heavyNbrs(m, e, [n]).map((s) => ({ s, e, inn: sameSide(m, e, n, s, mid), ring: m.isRingAtom(s) && m.isRingAtom(e) })));
  let flat = false;
  if (ends.some((l, i) => l.length && unknown(i ? d4 : d1, i ? d3 : d2) && !l[0].ring)){ flat = true; out.notes.push('da_diene_geometry_unknown'); }
  if (!flat && ends.every((l) => l.some((g) => g.inn && !g.ring))) return 'da_in_clash';
  const [f1, f2] = fb;
  const phileSubs = [f1, f2].flatMap((c) => heavyNbrs(m, c, [c === f1 ? f2 : f1]).map((s) => ({ s, c })));
  const ewg = phileSubs.filter((g) => isEWG(m, g.s));
  if (!ewg.length) out.notes.push('da_slow_dienophile');
  if (!yneDP && phileSubs.length > 1 && unknown(f1, f2) && !m.isRingBond(bondBetween(m, f1, f2))){ flat = true; if (!out.notes.includes('da_dienophile_geometry_unknown')) out.notes.push('da_dienophile_geometry_unknown'); }
  // faces wanted: diene out groups +1, in groups −1; dienophile: an EWG endo (+1, the same face as the out groups),
  // every other dienophile group cis/trans to it as it was on the dienophile
  const G = (ewg[0] || phileSubs[0]);
  const phileFace = (g) => (g === G ? 1 : g.c === G.c ? -1 : sameSide(m, f1, f2, g.s, G.s) ? 1 : -1);
  const dieneGroups = ends.flat();
  const endoMatters = dieneGroups.length > 0 && phileSubs.length > 0 && !yneDP;
  const assignments = !endoMatters || ewg.length ? [1] : [1, -1];
  if (assignments.length > 1) out.notes.push('da_endo_undecided');
  if (ewg.length && endoMatters) out.notes.push('da_endo');
  const list = [];
  const orients = [[f1, f2], [f2, f1]];
  const seenFlat = new Set();
  for (const [g1, g2] of orients){ // g1 bonds to d1, g2 to d4
    const b = buildProduct(OCL, m, { setOrder: [[d1, d2, 1], [d2, d3, 2], [d3, d4, 1], [f1, f2, yneDP ? 2 : 1]], addBonds: [[d1, g1, 1], [d4, g2, 1]] });
    const fid = flatId(OCL, b.mol);
    if (seenFlat.has(fid)) continue;
    seenFlat.add(fid);
    const ring = [d1, d2, d3, d4, g2, g1].map((a) => b.map[a]);
    const pm = b.mol; pm.ensureHelperArrays(M.cHelperCIP);
    const centres = ring.filter((a) => pm.isAtomStereoCenter(a));
    for (const sgn of assignments){
      const want = new Map();
      for (const g of dieneGroups) want.set(b.map[g.s] + ':' + b.map[g.e], g.inn ? -1 : 1);
      if (!yneDP) for (const g of phileSubs) want.set(b.map[g.s] + ':' + b.map[g.c], sgn * phileFace(g));
      let mol = pm, stereo = null;
      if (centres.length && flat) stereo = centres.length > 1 ? 'mixture' : 'racemic';
      else if (centres.length === 1) stereo = 'racemic';
      else if (centres.length > 1){
        const r3 = stereoByFaces(OCL, pm, ring, centres, want);
        if (!r3){ out.notes.push('da_stereo_3d_failed'); stereo = 'mixture'; }
        else { mol = r3.mol; stereo = r3.meso ? 'meso' : 'racemic'; }
      }
      list.push(product(mol, { key: [1], via: 'one step, three arrows (pericyclic)' + (ewg.length && endoMatters ? '; endo' : ''), orient: [g1, g2], stereo, da: true }));
    }
  }
  if (seenFlat.size > 1) out.notes.push('da_regio_two');
  out.products = rankProducts(list);
  const best = out.products[0];
  out.da = { d1, d2, d3, d4, f1: best.orient[0], f2: best.orient[1], yne: yneDP };
  out.alkene = [best.orient[0], best.orient[1]];
  out.subMol = daLayout(OCL, m, out.da, ends, k);
}
// The candidate whose 3D shape puts every group on its wanted face (relative to the other group on the same ring carbon,
// against the new six-ring's normal). Wanted faces are compared up to a global flip (both mirror images).
function stereoByFaces(OCL, pm, ring, centres, want){
  const fixed = centres[0], rest = centres.slice(1);
  for (let mask = 0; mask < 1 << rest.length; mask++){
    const cand = withParities(OCL, pm, [[fixed, 1], ...rest.map((a, i) => [a, (mask >> i) & 1 ? 2 : 1])]);
    let conf;
    try { conf = new OCL.ConformerGenerator(7, false).getOneConformerAsMolecule(cand.getCompactCopy()); } catch { conf = null; }
    if (!conf) continue;
    const P = (a) => [conf.getAtomX(a), conf.getAtomY(a), conf.getAtomZ(a)];
    const n = ringNormal(P, ring);
    const dot = (a, r) => { const p = P(a), q = P(r); return (p[0] - q[0]) * n[0] + (p[1] - q[1]) * n[1] + (p[2] - q[2]) * n[2]; };
    let agree = 0, against = 0;
    for (const [key, w] of want){
      const [s, r] = key.split(':').map(Number);
      if (!centres.includes(r)) continue;
      const others = []; for (let i = 0; i < conf.getAllConnAtoms(r); i++){ const o = conf.getConnAtom(r, i); if (o !== s && !ring.includes(o)) others.push(o); }
      if (others.length !== 1) continue;
      const face = Math.sign(dot(s, r) - dot(others[0], r));
      if (face === w) agree++; else against++;
    }
    if (agree && !against || against && !agree){
      const mirror = withParities(OCL, cand, centres.map((a) => [a, 3 - cand.getAtomParity(a)]));
      return { mol: cand, meso: mirror.getIDCode() === cand.getIDCode() };
    }
  }
  return null;
}
// The substrate drawn the way it reacts: the product's own layout (the diene in its U, the dienophile beside it), then the
// dienophile moved out by most of a bond, and an "in" group on a diene end turned into the U.
function daLayout(OCL, m, da, ends, k){
  const M = OCL.Molecule;
  const b = buildProduct(OCL, m, { setOrder: [[da.d1, da.d2, 1], [da.d2, da.d3, 2], [da.d3, da.d4, 1]], addBonds: [[da.d1, da.f1, 1], [da.d4, da.f2, 1]] });
  const pm = b.mol.getCompactCopy(), c = m.getCompactCopy();
  pm.inventCoordinates();
  const L = pm.getAverageBondLength() || 1;
  const pos = (a) => ({ x: pm.getAtomX(b.map[a]), y: pm.getAtomY(b.map[a]) });
  for (let a = 0; a < c.getAllAtoms(); a++){ const p = pos(a); c.setAtomX(a, p.x); c.setAtomY(a, p.y); }
  const mid = (u, v) => ({ x: (c.getAtomX(u) + c.getAtomX(v)) / 2, y: (c.getAtomY(u) + c.getAtomY(v)) / 2 });
  const A = mid(da.d2, da.d3), Bm = mid(da.f1, da.f2), d = Math.hypot(Bm.x - A.x, Bm.y - A.y) || 1;
  const v = { x: (Bm.x - A.x) / d * 0.5 * L, y: (Bm.y - A.y) / d * 0.5 * L };
  for (const a of k.phile.atoms){ c.setAtomX(a, c.getAtomX(a) + v.x); c.setAtomY(a, c.getAtomY(a) + v.y); }
  for (const [i, list] of ends.entries()){
    for (const g of list){
      if (!g.inn || g.ring) continue;
      const e = g.e, f = i ? da.f2 : da.f1;
      const dir = { x: c.getAtomX(f) - c.getAtomX(e), y: c.getAtomY(f) - c.getAtomY(e) }, dl = Math.hypot(dir.x, dir.y) || 1;
      const to = { x: c.getAtomX(e) + dir.x / dl * 0.8 * L, y: c.getAtomY(e) + dir.y / dl * 0.8 * L };
      const T = { x: to.x - c.getAtomX(g.s), y: to.y - c.getAtomY(g.s) };
      const sub = [g.s]; const seen = new Set([e, g.s]);
      for (let q = 0; q < sub.length; q++) for (const n of heavyNbrs(m, sub[q])) if (!seen.has(n)){ seen.add(n); sub.push(n); }
      for (const a of sub){ c.setAtomX(a, c.getAtomX(a) + T.x); c.setAtomY(a, c.getAtomY(a) + T.y); }
    }
  }
  c.ensureHelperArrays(M.cHelperRings);
  return c;
}
