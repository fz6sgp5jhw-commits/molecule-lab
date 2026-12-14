// Node: pair table, chair verdict and compound comparison (chair-compare.js).
import * as OCL from '../openchemlib.js';
import { compareCompounds, pairTable, stability, numberRing, allowedStates } from '../chair-compare.js';
import { findChairRings, buildChairs } from '../chair.js';
OCL.Resources.registerFromNodejs(new URL('../resources.json', import.meta.url).pathname);
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const chairsOf = (smi) => buildChairs(OCL, OCL.Molecule.fromSmiles(smi), findChairRings(OCL, OCL.Molecule.fromSmiles(smi))[0]);
const sorted = (s) => [...s].sort().join('');
const summary = (smi) => { const d = chairsOf(smi); return { d, rows: pairTable(d), st: stability(d) }; };

// 1. the textbook table itself
ok(/ee.*aa/.test(allowedStates(2, true)) && /ae/.test(allowedStates(2, false)), 'table: 1,3 cis = ee/aa, trans = ae');
ok(/ae/.test(allowedStates(1, true)) && /ee.*aa/.test(allowedStates(1, false)), 'table: 1,2 cis = ae, trans = ee/aa');
ok(/ae/.test(allowedStates(3, true)) && /ee.*aa/.test(allowedStates(3, false)), 'table: 1,4 cis = ae, trans = ee/aa');

// 2. cis / trans 1,3-dimethyl: the geometry must match the table, and the verdict must follow the energy
{
  const cis = summary('C[C@H]1CCC[C@@H](C)C1'), trans = summary('C[C@H]1CCC[C@H](C)C1');
  ok(cis.rows.length === 1 && cis.rows[0].relation === '1,3' && cis.rows[0].cis === true, 'cis-1,3: one pair, 1,3, cis');
  ok(cis.rows[0].states.map(sorted).sort().join() === 'aa,ee', 'cis-1,3: one chair ee, the other aa');
  ok(cis.st.axial.map(a => a.length).sort().join() === '0,2' && cis.st.axial[cis.st.winner].length === 0, 'cis-1,3: ee chair wins');
  ok(cis.st.deltaE !== 0 && Math.abs(cis.st.deltaE) > 3, `cis-1,3: diaxial chair is several kcal/mol up (${Math.abs(cis.st.deltaE).toFixed(1)})`);
  ok(trans.rows[0].cis === false && trans.rows.every(r => r.states.every(s => sorted(s) === 'ae')), 'trans-1,3: ae in both chairs');
  ok(trans.st.winner === -1 && /equally populated/.test(trans.st.why), 'trans-1,3: chairs equal, 50:50');
}

// 3. every 1,2,4-trimethyl isomer: the pair table agrees with the textbook table, in both chairs
{
  let n = 0, bad = 0, allEq = 0;
  for (const a of ['@', '@@']) for (const b of ['@', '@@']) for (const c of ['@', '@@']){
    const { rows } = summary(`C[C${a}H]1CC[C${b}H](C)C[C${c}H]1C`);
    n++;
    for (const r of rows){
      const want = r.allows.includes('ee') ? ['aa', 'ee'] : ['ae', 'ea'];
      if (!r.states.every(s => s && want.includes(s))) bad++;
    }
    if (rows.length === 3 && !rows.some(r => r.relation === '1,1')) { const s = summary(`C[C${a}H]1CC[C${b}H](C)C[C${c}H]1C`).st; if (s.axial.some(x => x.length === 0)) allEq++; }
  }
  ok(n === 8 && bad === 0, `1,2,4-trimethyl: all 8 isomers' chair states obey the cis/trans table (${bad} breaks)`);
  ok(allEq === 2, `1,2,4-trimethyl: exactly 2 isomers (an enantiomer pair) have an all-equatorial chair (${allEq})`);
}

// 4. 1,2,4-trimethyl all-equatorial vs a different isomer: stereoisomers, not a ring flip
{
  const eee = 'C[C@H]1CC[C@H](C)C[C@@H]1C', other = 'C[C@H]1CC[C@@H](C)C[C@H]1C';
  const r = compareCompounds(OCL, eee, other);
  ok(r.kind === 'diastereomers', `all-eq vs other 1,2,4 isomer: ${r.kind}`);
  ok(/1,2 trans/.test(r.reason) && /1,2 cis/.test(r.reason), 'the reason names the cis/trans difference');
  ok(r.a.stab.axial[r.a.stab.winner].length === 0 && r.b.stab.axial[r.b.stab.winner].length === 1, 'all-eq has 0 axial in its best chair, the other has 1');
  const mir = compareCompounds(OCL, eee, 'C[C@@H]1CC[C@@H](C)C[C@H]1C');
  ok(mir.kind === 'enantiomers', `all-eq vs its mirror image: ${mir.kind}`);
}

// 5. menthol: all three groups equatorial in the winning chair, three pairs with the right relations
{
  const { rows, st, d } = summary('CC(C)[C@@H]1CC[C@@H](C)C[C@H]1O');
  const key = rows.map(r => `${r.relation}${r.cis ? 'c' : 't'}`).sort().join();
  ok(key === '1,2t,1,3c,1,4t', `menthol pairs: ${key}`);
  ok(st.winner >= 0 && st.axial[st.winner].length === 0 && st.axial[1 - st.winner].length === 3, 'menthol: 0 axial in the winner, 3 in the flipped chair');
  ok(st.deltaE !== 0 && Math.abs(st.deltaE) > 3, `menthol: ΔE ${Math.abs(st.deltaE).toFixed(1)} kcal/mol`);
  const nm = numberRing(d), oh = d.chairs[0].subs.find(s => s.group === 'OH');
  ok(nm[oh.ringPos - 1] === 1, 'menthol: OH is ring atom 1');
}

// 6. 1,3 vs 1,4 isopropyl/methyl: constitutional isomers, and the reason says where the groups are
{
  const r = compareCompounds(OCL, 'CC(C)C1CCCC(C)C1', 'CC(C)C1CCC(C)CC1');
  ok(r.kind === 'constitutional' && /1,3/.test(r.reason) && /1,4/.test(r.reason), `1,3 vs 1,4: ${r.kind}`);
  ok(compareCompounds(OCL, 'CC1CCCCC1', 'CCC1CCCCC1').kind === 'different', 'different formulas: different compounds');
}

// 7. same compound / cis vs trans / meso handled
{
  ok(compareCompounds(OCL, 'C[C@H]1CCC[C@@H](C)C1', 'C[C@@H]1CCC[C@H](C)C1').kind === 'identical', 'cis-1,3 (meso) equals its mirror image: identical');
  ok(compareCompounds(OCL, 'C[C@H]1CCC[C@@H](C)C1', 'C[C@H]1CCC[C@@H](C)C1').kind === 'identical', 'same SMILES: identical');
  ok(compareCompounds(OCL, 'C[C@H]1CCC[C@H](C)C1', 'C[C@@H]1CCC[C@@H](C)C1').kind === 'enantiomers', 'trans-1,3 and its mirror image: enantiomers');
  ok(compareCompounds(OCL, 'C[C@H]1CCC[C@@H](C)C1', 'C[C@H]1CCC[C@H](C)C1').kind === 'diastereomers', 'cis vs trans 1,3: stereoisomers');
  const u = compareCompounds(OCL, 'CC1CCCC(C)C1', 'C[C@H]1CCC[C@@H](C)C1');
  ok(u.warnings.length === 1 && /no configuration/.test(u.warnings[0]), 'unspecified stereocentres are flagged, not guessed');
  ok(compareCompounds(OCL, 'not a smiles ((', 'CC').kind === 'error', 'bad input: error, not a guess');
  const acyc = compareCompounds(OCL, 'C[C@H](O)CC', 'C[C@@H](O)CC');
  ok(acyc.kind === 'enantiomers' && acyc.a === null, 'no ring: still compares stereo (butan-2-ol R/S)');
  const geminal = summary('CC1(C)CCCCC1');
  ok(geminal.rows.length === 1 && geminal.rows[0].relation === '1,1' && geminal.rows[0].states.every(s => sorted(s) === 'ae'), '1,1-dimethyl: geminal pair, always one axial');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
