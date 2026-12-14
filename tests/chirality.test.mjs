// Node: chirality report (chirality.js): stereocentres, chiral / achiral / meso, the mirror plane.
import * as OCL from '../openchemlib.js';
import { chiralityReport } from '../chirality.js';
OCL.Resources.registerFromNodejs(new URL('../resources.json', import.meta.url).pathname);
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const rep = (smi) => chiralityReport(OCL, OCL.Molecule.fromSmiles(smi));

// the three trichlorocyclohexanes from the practice test
{
  const r123 = rep('Cl[C@H]1CCC[C@H](Cl)[C@@H]1Cl'), r135 = rep('Cl[C@H]1C[C@@H](Cl)C[C@H](Cl)C1');
  ok(r123.verdict === 'chiral' && JSON.stringify(r123.pattern.locants) === '[1,2,3]', `1,2,3 (trans,trans): chiral, pattern ${r123.pattern.locants}`);
  ok(r123.count === 2, '1,2,3 (trans,trans): the middle C has two identical ligands, so it is not a stereocentre (2 centres)');
  ok(r135.verdict === 'meso' && r135.count === 3 && JSON.stringify(r135.pattern.locants) === '[1,3,5]', '1,3,5 all-cis: achiral (meso), 3 centres');
  ok(r135.plane && r135.plane.through.join() === 'C3,C7,Cl8' && !r135.plane.improper, `1,3,5 all-cis: plane passes through ${r135.plane && r135.plane.through}`);
  ok(/mirror plane passes through C3, C7, Cl8/.test(r135.text), '1,3,5: the text names the atoms');
}
// 1,2,4: no stereo arrangement has any mirror symmetry
{
  let n = 0, chiral = 0;
  for (const a of ['@', '@@']) for (const b of ['@', '@@']) for (const c of ['@', '@@']){ n++; if (rep(`Cl[C${a}H]1CC[C${b}H](Cl)C[C${c}H]1Cl`).verdict === 'chiral') chiral++; }
  ok(n === 8 && chiral === 8, `1,2,4-trichloro: all 8 stereo arrangements are chiral (${chiral}/8)`);
  ok(/no mirror symmetry is possible/.test(rep('Cl[C@H]1CC[C@H](Cl)C[C@@H]1Cl').text) && /1,2,4/.test(rep('Cl[C@H]1CC[C@H](Cl)C[C@@H]1Cl').text), '1,2,4: says no plane is possible and shows the pattern');
}
// 1,2,3: of the stereo arrangements, the all-cis and the cis,trans,cis are meso; the trans,trans pair is chiral
{
  const kinds = {};
  for (const a of ['@', '@@']) for (const b of ['@', '@@']) for (const c of ['@', '@@']){ const v = rep(`Cl[C${a}H]1CCC[C${b}H](Cl)[C${c}H]1Cl`).verdict; kinds[v] = (kinds[v] || 0) + 1; }
  ok(kinds.meso > 0 && kinds.chiral > 0 && !kinds.undetermined, `1,2,3-trichloro mixes meso and chiral isomers: ${JSON.stringify(kinds)}`);
}
// meso hexane
{
  const m = rep('CC[C@H](C)[C@H](C)CC'), c = rep('CC[C@H](C)[C@@H](C)CC');
  ok(m.verdict === 'meso' && m.count === 2 && m.centres.map(x => x.label).sort().join() === 'R,S', '3,4-dimethylhexane (R,S): meso, one R and one S');
  ok(m.plane.through.length === 0 && m.plane.bondMidpoints.join() === 'C3–C5', `meso hexane: plane through the middle of the ${m.plane.bondMidpoints} bond`);
  ok(c.verdict === 'chiral' && c.centres.map(x => x.label).join() === 'S,S', '3,4-dimethylhexane (S,S): chiral');
  const t = rep('OC(=O)[C@H](O)[C@H](O)C(=O)O');
  ok(t.verdict === 'meso' && rep('OC(=O)[C@H](O)[C@@H](O)C(=O)O').verdict === 'chiral', 'tartaric acid: meso vs chiral');
}
// cocaine: 4 stereocentres, two of them bridgeheads, each with four groups
{
  const c = rep('CN1[C@H]2CC[C@@H]1[C@H]([C@H](C2)OC(=O)c1ccccc1)C(=O)OC');
  ok(c.count === 4 && c.verdict === 'chiral', `cocaine: ${c.count} stereocentres, ${c.verdict}`);
  ok(c.centres.every(x => x.groups.length === 4) && c.centres.every(x => x.label === 'R' || x.label === 'S'), 'cocaine: every centre lists four groups and an R/S label');
  ok(c.centres.filter(x => x.bridgehead).length === 2, `cocaine: two bridgehead centres are included (${c.centres.filter(x => x.bridgehead).length})`);
}
// ring cis/trans centres with no R/S are still counted
{
  const c14 = rep('C[C@H]1CC[C@H](C)CC1');
  ok(c14.count === 2 && c14.verdict === 'meso' && c14.centres.every(x => /ring cis\/trans/.test(x.label)), 'cis-1,4-dimethylcyclohexane: two ring centres, no R/S, achiral');
  ok(/ring cis\/trans/.test(c14.centres[0].label) && c14.plane.through.join().includes('C2') && c14.plane.through.join().includes('C5'), 'cis-1,4: plane contains both ring carbons that carry a methyl');
}
// edge cases: never guess
{
  ok(rep('CC1CCCC(C)C1').verdict === 'undetermined' && /no configuration/.test(rep('CC1CCCC(C)C1').text), 'no configuration drawn: undetermined, says why');
  ok(rep('CCCC').verdict === 'none' && rep('CCCC').count === 0, 'butane: no stereocentres');
  const m = rep('C[C@H](O)C(=O)O');
  ok(m.verdict === 'chiral' && m.centres[0].groups.length === 4 && m.centres[0].groups.includes('H') && m.centres[0].groups.includes('OH'), `lactic acid: chiral, groups ${m.centres[0].groups.join(' / ')}`);
  // consistency: whenever the verdict is meso a mirror plane (or a stated improper axis) was found
  const set = ['C[C@H]1CCC[C@@H](C)C1', 'C[C@H]1CCC[C@H](C)C1', 'C[C@H]1CC[C@H](C)CC1', 'C[C@@H]1CC[C@H](C)CC1', 'C[C@@H]1CCCC[C@@H]1C', 'C[C@@H]1CCCC[C@H]1C', 'C[C@H](Cl)[C@H](C)Cl', 'C[C@H](Cl)[C@@H](C)Cl'];
  const bad = set.filter(s => { const r = rep(s); return r.verdict === 'meso' && !r.plane; });
  ok(bad.length === 0, `every meso verdict has its plane located (${bad.length} without)`);
  ok(rep('C[C@@H]1CCCC[C@@H]1C').verdict === 'meso' && rep('C[C@@H]1CCCC[C@H]1C').verdict === 'chiral', 'cis-1,2-dimethylcyclohexane meso, trans chiral');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
