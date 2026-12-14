// Chair comparison and the substituent pair table (plain ES module, browser and Node, no DOM).
// Everything here is read from `buildChairs` (OpenChemLib geometry + MMFF energies) or from OpenChemLib ID codes.
// Nothing is guessed: if a ring can't be built the functions say so.
import { findChairRings, buildChairs } from './chair.js';
import { mirrorId } from './chirality.js';

const lexLess = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

/**
 * Textbook ring numbering for a buildChairs result: an OH/NH2/SH group (or a ring heteroatom) gets 1,
 * then the lowest numbers for the other groups. Returns numMap where numMap[ringPos - 1] = textbook number.
 * (Moved here from index.html so the pair table and the Chair tab share one numbering.)
 */
export function numberRing(d){
  const groups = d.chairs[0].subs.filter(s => !s.isH);
  let bestMap = null, bestScore = null;
  for (let start = 0; start < 6; start++) for (const dir of [1, -1]){
    const map = Array.from({ length: 6 }, (_, k) => ((dir * (k - start) + 12) % 6) + 1);
    const suffix = groups.some(g => /^(OH|NH2|SH)$/.test(g.group) && map[g.ringPos - 1] === 1) ? 0 : 1;
    const hetero = d.ringLabels.some((e, k) => e !== 'C' && map[k] === 1) ? 0 : 1;
    const locs = groups.map(g => map[g.ringPos - 1]).sort((a, b) => a - b);
    const score = [hetero, suffix, ...locs];
    if (!bestScore || lexLess(score, bestScore)){ bestScore = score; bestMap = map; }
  }
  return bestMap;
}

const ringDist = (i, j) => { const d = Math.abs(i - j) % 6; return Math.min(d, 6 - d); };
const REL = ['1,1', '1,2', '1,3', '1,4'];

// What a pair of groups can do in a chair, from the cis/trans relation (the textbook table).
export function allowedStates(dist, cis){
  if (dist === 0) return 'one axial, one equatorial (geminal)';
  const odd = dist === 1 || dist === 3; // 1,2 and 1,4 behave alike; 1,3 is the reverse
  return (odd ? cis : !cis) ? 'one axial, one equatorial (ae)' : 'both equatorial (ee) or both axial (aa)';
}
const stateOf = (x, y) => (x.axial ? 'a' : 'e') + (y.axial ? 'a' : 'e');

/**
 * Every pair of non-hydrogen groups on the ring: relation (1,2 / 1,3 / 1,4), cis or trans, what that allows,
 * and what each chair actually has (read from the geometry).
 * d = buildChairs result, numMap optional (numberRing(d) by default).
 */
export function pairTable(d, numMap = numberRing(d)){
  const [c0] = d.chairs;
  const gs = c0.subs.filter(s => !s.isH && s.group !== 'ring');
  const no = (s) => numMap[s.ringPos - 1];
  gs.sort((a, b) => no(a) - no(b));
  const rows = [];
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++){
    const a = gs[i], b = gs[j], dist = ringDist(a.ringPos, b.ringPos);
    const cis = dist === 0 ? null : a.up === b.up;
    const states = d.chairs.map(c => {
      const x = c.subs.find(s => s.atom === a.atom), y = c.subs.find(s => s.atom === b.atom);
      return x && y ? stateOf(x, y) : null;
    });
    rows.push({ a: { no: no(a), group: a.group }, b: { no: no(b), group: b.group }, relation: REL[dist], dist, cis,
      allows: allowedStates(dist, cis), states });
  }
  return rows;
}

/**
 * Which chair wins, and why. The verdict is the force-field energy; the axial count is the reason a student can check.
 * Returns null when there is only one chair (fused ring: no flip).
 */
export function stability(d, numMap = numberRing(d)){
  if (d.chairs.length !== 2) return null;
  const axialOf = (c) => c.subs.filter(s => !s.isH && s.axial && s.group !== 'ring').map(s => ({ no: numMap[s.ringPos - 1], group: s.group })).sort((a, b) => a.no - b.no);
  const ax = d.chairs.map(axialOf);
  const dE = d.chairs[1].energy - d.chairs[0].energy;
  const win = Math.abs(dE) < 0.05 ? -1 : dE > 0 ? 0 : 1;
  const list = (x) => x.length ? x.map(g => `${g.group} on ${g.no}`).join(' and ') : 'none';
  let why;
  if (win < 0){
    why = ax[0].length === ax[1].length
      ? `Both chairs have ${ax[0].length} axial group${ax[0].length === 1 ? '' : 's'} and the same energy, so they are equally populated.`
      : `The energies are equal within 0.05 kcal/mol, so both chairs are populated.`;
  } else {
    const fewer = ax[0].length === ax[1].length ? -1 : ax[0].length < ax[1].length ? 0 : 1;
    const name = ['A', 'B'][win], other = ['A', 'B'][1 - win];
    const gap = Math.abs(dE).toFixed(1);
    if (fewer === win) why = `Chair ${name} has fewer axial groups (${list(ax[win])}; chair ${other} has ${list(ax[1 - win])}), so less 1,3-diaxial crowding. Force-field energy agrees: ${gap} kcal/mol lower.`;
    else if (fewer < 0) why = `Both chairs have ${ax[0].length} axial group${ax[0].length === 1 ? '' : 's'}, so the count doesn’t decide it: chair ${name} puts ${list(ax[win])} axial against ${list(ax[1 - win])} in chair ${other}. The force-field energy is ${gap} kcal/mol lower for chair ${name}.`;
    else why = `Chair ${other} has fewer axial groups, but the force field puts chair ${name} ${gap} kcal/mol lower (${list(ax[win])} axial), so crowding between the groups matters here, not just the count.`;
  }
  return { winner: win, deltaE: dE, axial: ax, why };
}

// ---------- comparing two compounds ----------
const NOSTEREO = (OCL, m) => OCL.CanonizerUtil.getIDCode(m, OCL.CanonizerUtil.NOSTEREO);
function unspecifiedCentres(OCL, m){
  const c = m.getCompactCopy(); c.ensureHelperArrays(OCL.Molecule.cHelperParities);
  let n = 0;
  for (let a = 0; a < c.getAtoms(); a++) if (c.isAtomStereoCenter(a) && c.getAtomParity(a) === 3) n++;
  return n;
}
const pairLabel = (r) => `${r.relation}${r.cis === null ? '' : r.cis ? ' cis' : ' trans'} (${[r.a.group, r.b.group].sort().join(' / ')})`;
const posLabel = (r) => `${r.relation} (${[r.a.group, r.b.group].sort().join(' / ')})`;

function describeRing(OCL, m, opts){
  const rings = findChairRings(OCL, m);
  if (!rings.length) return null;
  const d = buildChairs(OCL, m, rings[0], opts);
  if (d.error) return { error: d.error };
  const numMap = numberRing(d);
  const groups = d.chairs[0].subs.filter(s => !s.isH && s.group !== 'ring').map(s => s.group).sort();
  return { d, numMap, groups, pairs: pairTable(d, numMap), stab: stability(d, numMap), extraRings: rings.length - 1 };
}

/**
 * Compare two structures (SMILES or Molecule objects), the question "same compound, ring flip, stereoisomers or
 * constitutional isomers?".
 * kind: 'identical' | 'enantiomers' | 'diastereomers' | 'constitutional' | 'different' | 'error'
 */
export function compareCompounds(OCL, A, B, opts = {}){
  const parse = (x) => { try { const m = typeof x === 'string' ? OCL.Molecule.fromSmiles(x.trim()) : x.getCompactCopy(); return m.getAllAtoms() ? m : null; } catch { return null; } };
  const ma = parse(A), mb = parse(B);
  if (!ma || !mb) return { kind: 'error', reason: `Couldn’t read ${!ma ? 'the first' : 'the second'} structure as a SMILES.` };
  const warnings = [];
  for (const [m, n] of [[ma, 'first'], [mb, 'second']]){
    const u = unspecifiedCentres(OCL, m);
    if (u) warnings.push(`The ${n} structure has ${u} stereocentre${u > 1 ? 's' : ''} with no configuration given, so its cis/trans answer is not defined. Add @ / @@ to the SMILES.`);
  }
  const ra = describeRing(OCL, ma, opts), rb = describeRing(OCL, mb, opts);
  const out = { warnings, a: ra, b: rb };
  if (ra && ra.error) return { ...out, kind: 'error', reason: `First structure: ${ra.error}` };
  if (rb && rb.error) return { ...out, kind: 'error', reason: `Second structure: ${rb.error}` };

  const flat = (m) => NOSTEREO(OCL, m);
  if (flat(ma) !== flat(mb)){
    const fa = ma.getMolecularFormula().formula, fb = mb.getMolecularFormula().formula;
    if (fa !== fb) return { ...out, kind: 'different', reason: `Different compounds: the formulas differ (${fa} and ${fb}).` };
    let why = `Constitutional isomers: both are ${fa}, but the atoms are connected differently.`;
    if (ra && rb && ra.groups.join() === rb.groups.join()){
      const pa = ra.pairs.map(posLabel).sort(), pb = rb.pairs.map(posLabel).sort();
      why = `Constitutional isomers: the same groups (${ra.groups.join(', ') || 'none'}) sit at different ring positions. First: ${pa.join('; ') || 'none'}. Second: ${pb.join('; ') || 'none'}.`;
    }
    return { ...out, kind: 'constitutional', reason: why };
  }
  const ia = ma.getIDCode(), ib = mb.getIDCode();
  if (ia === ib) return { ...out, kind: 'identical', reason: ra
    ? 'Same compound: same connectivity and the same configuration at every stereocentre. Two chair drawings of it are ring-flip forms of one molecule, and the flip never changes which face a group is on.'
    : 'Same compound: same connectivity and the same configuration at every stereocentre.' };
  if (mirrorId(OCL, ma) === ib) return { ...out, kind: 'enantiomers', reason: 'Stereoisomers that are non-superimposable mirror images (enantiomers): every stereocentre is inverted. Their energies and chair shapes are identical; they only differ with chiral partners.' };
  let why = 'Stereoisomers that are not mirror images (diastereomers): same connectivity, a different arrangement in space at one or more stereocentres.';
  if (ra && rb){
    const pa = ra.pairs.map(pairLabel).sort(), pb = rb.pairs.map(pairLabel).sort();
    const onlyA = pa.filter(x => !pb.includes(x)), onlyB = pb.filter(x => !pa.includes(x));
    if (onlyA.length || onlyB.length) why += ` On the ring, the first has ${onlyA.join('; ') || 'nothing different'}; the second has ${onlyB.join('; ') || 'nothing different'}.`;
    const ax = (r) => r.stab ? r.stab.axial[r.stab.winner < 0 ? 0 : r.stab.winner].length : null;
    if (ax(ra) !== null && ax(rb) !== null) why += ` Axial groups in the more stable chair: ${ax(ra)} for the first, ${ax(rb)} for the second.`;
  }
  return { ...out, kind: 'diastereomers', reason: why };
}
