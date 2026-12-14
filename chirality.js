// Chirality report (plain ES module, browser and Node, no DOM).
// Stereocentres, chiral / achiral / meso and, for meso compounds, where the mirror plane is.
// Everything comes from OpenChemLib (parities, CIP labels, ID codes). A mirror image is made by flipping x and
// comparing ID codes; the plane is found by searching the molecule's graph symmetries for one that inverts
// every stereocentre. If something can't be decided the report says so; it never guesses.

export function mirrorId(OCL, m){
  const c = OCL.Molecule.fromMolfile(m.toMolfile());
  for (let a = 0; a < c.getAllAtoms(); a++) c.setAtomX(a, -c.getAtomX(a));
  return OCL.Molecule.fromMolfile(c.toMolfile()).getIDCode();
}

// Ring junction / bridgehead: a ring atom with three or more ring bonds (fusion, bridge or spiro atom).
const ringBonds = (m, a) => { let n = 0; for (let i = 0; i < m.getConnAtoms(a); i++) if (m.isRingBond(m.getBond(a, m.getConnAtom(a, i)))) n++; return n; };

function groupLabel(m, nb, from){
  const hs = m.getAllHydrogens(nb);
  const el = m.getAtomLabel(nb);
  const ring = m.isRingBond(m.getBond(from, nb));
  return (el === 'C' && !hs && m.getConnAtoms(nb) === 1 ? el : el + (hs ? 'H' + (hs > 1 ? hs : '') : '')) + (ring ? ' (ring)' : '');
}

// Permutation sign (+1 / -1) of the list relative to its sorted order.
const sign = (list) => { let s = 1; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i] > list[j]) s = -s; return s; };

/** Symmetries of the graph that invert every stereocentre (mirror symmetry). Returns [{map, fixed, swaps}], involutions first. */
function mirrorSymmetries(OCL, m, centres, limit = 300000){
  const n = m.getAtoms();
  const flat = m.getCompactCopy(); flat.stripStereoInformation(); flat.ensureHelperArrays(OCL.Molecule.cHelperSymmetrySimple);
  const cls = Array.from({ length: n }, (_, a) => flat.getSymmetryRank(a));
  // BFS order; give up on several fragments
  const order = [0], seen = new Set([0]);
  for (let k = 0; k < order.length; k++){ const a = order[k]; for (let i = 0; i < m.getConnAtoms(a); i++){ const b = m.getConnAtom(a, i); if (!seen.has(b)){ seen.add(b); order.push(b); } } }
  if (order.length !== n) return { error: 'several separate pieces' };
  const nbrs = Array.from({ length: n }, (_, a) => Array.from({ length: m.getConnAtoms(a) }, (_, i) => m.getConnAtom(a, i)));
  const bondOrder = (a, b) => { const bd = m.getBond(a, b); return bd < 0 ? 0 : m.getBondOrder(bd); };
  const cipB = (a, b) => m.getBondCIPParity(m.getBond(a, b));
  const sigma = new Array(n).fill(-1), used = new Array(n).fill(false);
  const found = []; let nodes = 0;
  const centreOk = (s) => {
    const t = sigma[s]; if (t < 0) return true;
    if (nbrs[s].some(x => sigma[x] < 0)) return true;
    const ps = m.getAtomParity(s), pt = m.getAtomParity(t);
    const img = nbrs[s].slice().sort((a, b) => a - b).map(x => sigma[x]);
    const flip = sign(img) < 0;             // an odd reordering of the neighbours also flips the parity
    const want = (ps === 1 ? 2 : 1);        // a mirror inverts: R-like <-> S-like
    return pt === (flip ? ps : want);
  };
  const bondsOk = (a) => {
    for (const b of nbrs[a]) if (sigma[b] >= 0){
      if (bondOrder(sigma[a], sigma[b]) !== bondOrder(a, b)) return false;
      const c1 = cipB(a, b), c2 = cipB(sigma[a], sigma[b]);
      if ((c1 === 1 || c1 === 2 || c2 === 1 || c2 === 2) && c1 !== c2) return false;
    }
    return true;
  };
  const isCentre = new Set(centres);
  const go = (k) => {
    if (nodes++ > limit || found.length >= 40) return;
    if (k === n){
      for (const s of centres) if (!centreOk(s)) return;
      found.push(sigma.slice()); return;
    }
    const a = order[k];
    for (let t = 0; t < n; t++){
      if (used[t] || cls[t] !== cls[a] || nbrs[t].length !== nbrs[a].length) continue;
      sigma[a] = t; used[t] = true;
      let ok = bondsOk(a);
      if (ok) for (const x of [a, ...nbrs[a]]) if (isCentre.has(x) && !centreOk(x)){ ok = false; break; }
      if (ok) go(k + 1);
      sigma[a] = -1; used[t] = false;
    }
  };
  go(0);
  const out = found.map(map => {
    const fixed = [], swaps = [];
    for (let a = 0; a < n; a++){ if (map[a] === a) fixed.push(a); else if (map[a] > a && map[map[a]] === a) swaps.push([a, map[a]]); }
    const involution = map.every((t, a) => map[t] === a);
    return { map, fixed, swaps, involution };
  });
  out.sort((x, y) => (y.involution - x.involution) || (y.fixed.length - x.fixed.length));
  return { list: out, truncated: nodes > limit };
}

// Substitution pattern of a single ring: the lowest locants of the atoms that carry a group.
function ringPattern(m){
  const rs = m.getRingSet();
  if (rs.getSize() !== 1) return null;
  const ring = rs.getRingAtoms(rs.getSize() - 1).slice();
  // put the ring atoms in bonded order
  const ord = [ring[0]];
  while (ord.length < ring.length){
    const last = ord[ord.length - 1];
    const next = ring.find(x => !ord.includes(x) && m.getBond(last, x) >= 0);
    if (next === undefined) return null;
    ord.push(next);
  }
  const carries = ord.map(a => { let k = 0; for (let i = 0; i < m.getConnAtoms(a); i++) if (!ring.includes(m.getConnAtom(a, i))) k++; return k; });
  let best = null;
  for (let s = 0; s < ord.length; s++) for (const dir of [1, -1]){
    const loc = [];
    for (let k = 0; k < ord.length; k++){ const c = carries[(s + dir * k + ord.length * 2) % ord.length]; for (let j = 0; j < c; j++) loc.push(k + 1); }
    if (!best || loc.some((x, i) => x !== best[i] && (x < best[i]) && loc.slice(0, i).every((y, j) => y === best[j]))) best = loc;
  }
  return { size: ord.length, locants: best };
}

/**
 * @returns {{
 *   count, centres: [{atom, no, el, label, bridgehead, groups:[string], defined}],
 *   verdict: 'none'|'chiral'|'achiral'|'meso'|'undetermined',
 *   plane: null | {through:[string], bondMidpoints:[string], swaps:[[string,string]], improper:boolean},
 *   pattern: null | {size, locants}, text }}
 */
export function chiralityReport(OCL, mol){
  const m = mol.getCompactCopy();
  m.removeExplicitHydrogens();
  m.ensureHelperArrays(OCL.Molecule.cHelperCIP);
  const nm = (a) => m.getAtomLabel(a) + (a + 1);
  const centres = [];
  for (let a = 0; a < m.getAtoms(); a++){
    const p = m.getAtomParity(a);
    if (!(p === 1 || p === 2 || (p === 3 && m.isAtomStereoCenter(a)))) continue;
    const cip = m.getAtomCIPParity(a);
    const inRing = m.isRingAtom(a);
    const defined = p !== 3;
    const label = !defined ? 'not specified' : cip === 1 ? 'R' : cip === 2 ? 'S' : inRing ? 'ring cis/trans (no R/S)' : 'no R/S (pseudo)';
    const groups = [];
    for (let i = 0; i < m.getConnAtoms(a); i++) groups.push(groupLabel(m, m.getConnAtom(a, i), a));
    for (let h = 0; h < m.getImplicitHydrogens(a); h++) groups.push('H');
    centres.push({ atom: a, no: a + 1, el: m.getAtomLabel(a), label, bridgehead: ringBonds(m, a) >= 3, groups, defined });
  }
  const pattern = ringPattern(m);
  const out = { count: centres.length, centres, verdict: 'none', plane: null, pattern, text: '' };
  const patt = pattern && pattern.locants.length ? ` Ring groups at ${[...new Set(pattern.locants)].join(',')}.` : '';

  const unspecified = centres.filter(c => !c.defined).length;
  if (unspecified){
    out.verdict = 'undetermined';
    out.text = `${unspecified} of ${centres.length} stereocentre${centres.length > 1 ? 's' : ''} ha${unspecified > 1 ? 've' : 's'} no configuration drawn, so chirality can’t be decided. Add wedges (or @ / @@ in a SMILES).${patt}`;
    return out;
  }
  const chiral = mirrorId(OCL, m) !== m.getIDCode();
  if (!centres.length){
    out.verdict = chiral ? 'chiral' : 'none';
    out.text = chiral ? 'Chiral, with no stereocentre (the chirality comes from an axis or plane, for example in an allene or a twisted biaryl).' : 'No stereocentres: achiral.';
    return out;
  }
  if (chiral){
    out.verdict = 'chiral';
    out.text = `Chiral: ${centres.length} stereocentre${centres.length > 1 ? 's' : ''}, and the molecule can’t be superimposed on its mirror image, so no mirror symmetry is possible for this arrangement.${patt}`;
    return out;
  }
  out.verdict = 'meso';
  const sym = mirrorSymmetries(OCL, m, centres.map(c => c.atom));
  if (sym.error || !sym.list.length){
    out.text = `Achiral (meso): ${centres.length} stereocentre${centres.length > 1 ? 's' : ''}, but the molecule is its own mirror image. The symmetry itself wasn’t located${sym.error ? ` (${sym.error})` : ''}.${patt}`;
    return out;
  }
  const best = sym.list[0];
  const mid = best.swaps.filter(([a, b]) => m.getBond(a, b) >= 0).map(([a, b]) => `${nm(a)}–${nm(b)}`);
  const through = best.fixed.map(nm);
  out.plane = { through, bondMidpoints: mid, swaps: best.swaps.filter(([a, b]) => m.getBond(a, b) < 0).map(([a, b]) => [nm(a), nm(b)]), improper: !best.involution };
  const where = [];
  if (through.length) where.push(`through ${through.join(', ')}`);
  if (mid.length) where.push(`through the middle of the ${mid.join(', ')} bond${mid.length > 1 ? 's' : ''}`);
  out.text = best.involution
    ? `Achiral (meso): ${centres.length} stereocentres, but the molecule is its own mirror image. In the symmetric conformation the mirror plane passes ${where.join(' and ') || 'between the two halves'}; it swaps the matching atoms on either side.${patt}`
    : `Achiral (meso): ${centres.length} stereocentres, but the molecule is its own mirror image through an improper rotation (no single mirror plane).${patt}`;
  return out;
}
