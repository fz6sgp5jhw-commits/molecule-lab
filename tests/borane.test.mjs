// Round 2 engine tests, Node only: BH3 alone (organoborane), the guard for boron-containing molecules,
// the O3/Hg wording, and the structured "close call" flag. Prints one line per failure; exit 1 if any.
// Written for the lessons' copy of the engine; moved here when the two engines became one (T8, 2026-12-22).
import { readFileSync } from 'node:fs';
import * as OCL from '../openchemlib.js';
import { runSequence, predict } from '../predict.js';
import { parseSequence, parseStep, findReagent } from '../reagents.js';

const here = (p) => new URL(p, import.meta.url).pathname;
OCL.Resources.registerFromNodejs(here('../resources.json'));
const data = {
  rules: JSON.parse(readFileSync(here('../data/rules.json'))),
  cat: JSON.parse(readFileSync(here('../data/reagents.json'))),
  additions: JSON.parse(readFileSync(here('../data/additions.json'))),
};
const M = OCL.Molecule;
const fails = [];
let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) fails.push(msg); };

// canonical form without stereo marks lost: the ID code of a SMILES (keeps stereo)
const idOf = (smi) => M.fromSmiles(smi).getIDCode();
// B in a SMILES text becomes O in the same place: the "swap the atoms" comparison, so R/S letters (whose priorities differ) never matter
const swapBtoO = (smi) => smi.replace(/\[BH\d?\]|B(?![a-z])/, 'O');

const step = (text) => { const s = parseStep(data.cat, text); if (s.error) throw new Error(s.error); return s; };
const run = (smi, texts) => runSequence(OCL, M.fromSmiles(smi), texts.map(step), data);
const first = (r) => r.steps[0];
const majors = (st) => (st.res && st.res.pathways.Addition ? st.res.pathways.Addition.products.filter((p) => p.rank === 'major' || p.rank === 'competing') : []);

// ---------- BH3 alone, compared with the full BH3 then H2O2/HO- ----------
function compare(label, smi, expectCount){
  const alone = first(run(smi, ['BH3']));
  const full = first(run(smi, ['BH3·THF; H2O2/OH-']));
  ok(!alone.stop && !full.stop, `${label}: both runs gave a product (alone stop=${alone.stop}, full stop=${full.stop})`);
  if (alone.stop || full.stop) return { alone, full };
  const pa = alone.res.pathways.Addition.products, pf = full.res.pathways.Addition.products;
  ok(pa.length === pf.length, `${label}: same number of products (${pa.length} vs ${pf.length})`);
  if (expectCount !== undefined) ok(pf.length === expectCount, `${label}: expected ${expectCount} product(s), got ${pf.length}`);
  // every BH2 product, with B swapped for O, is exactly one of the full sequence's products (same rank too)
  for (const p of pa){
    ok(/B/.test(p.smiles), `${label}: the alone product has a B (${p.smiles})`);
    const swapped = idOf(swapBtoO(p.smiles));
    const twin = pf.find((q) => q.idcode === swapped);
    ok(!!twin, `${label}: BH2 product ${p.smiles} with B -> O matches a full-sequence product (${pf.map((q) => q.smiles).join(' | ')})`);
    if (twin) ok(twin.rank === p.rank, `${label}: same rank (${p.rank} vs ${twin.rank})`);
  }
  // the BH2 group is on the carbon that gets the OH in the full sequence: swapping makes the SAME atoms, so also compare the formula
  const fa = pa[0].mol.getMolecularFormula().formula, ff = pf[0].mol.getMolecularFormula().formula;
  ok(/B/.test(fa) && !/B/.test(ff), `${label}: formulas ${fa} / ${ff}`);
  ok(alone.res.addition.borane === true && full.res.addition.borane === false, `${label}: borane flag only on the alone result`);
  ok(alone.res.addition.faceTier === full.res.addition.faceTier, `${label}: same face tier (${alone.res.addition.faceTier} vs ${full.res.addition.faceTier})`);
  ok(alone.res.addition.closeCall === full.res.addition.closeCall, `${label}: same close-call flag`);
  return { alone, full };
}

const owner = compare('owner problem CC1=CCCC[C@H]1C', 'CC1=CCCC[C@H]1C');
compare('cyclohexene', 'C1=CCCCC1', 1);
compare('1-methylcyclopentene', 'CC1=CCCC1');
compare('terminal alkene propene', 'C=CC', 1);
compare('1-methylcyclohexene', 'CC1=CCCCC1');
compare('3-methylcyclohexene (tier 3 or mixture still matches)', 'C1=CCCC(C)C1');
compare('(E)-but-2-ene (tie: both carbons the same)', 'C/C=C/C');

// B ends on the less substituted carbon (the carbon that would get the OH): 1-methylcyclopentene, 2-position
{
  const r = first(run('CC1=CCCC1', ['BH3']));
  const p = r.res.pathways.Addition.products[0].mol;
  // the carbon holding B has two ring neighbours and one H; the carbon holding the methyl has no B
  let bOn = null;
  for (let a = 0; a < p.getAtoms(); a++) if (p.getAtomicNo(a) === 5) bOn = p.getConnAtom(a, 0);
  ok(bOn !== null && p.getAllHydrogens(bOn) === 1, '1-methylcyclopentene: B sits on the CH carbon (less substituted)');
  ok(r.res.pathways.Addition.products[0].smiles.includes('B'), '1-methylcyclopentene: SMILES has B');
}
// the owner's molecule: face is decided by the course rule (a close call) and B and the methyl end up trans
ok(owner.alone.res.addition.closeCall === true || owner.alone.res.addition.faceTier === 1 || owner.alone.res.addition.faceTier === 3,
  `owner problem: face tier is reported (${owner.alone.res.addition.faceTier}, ratio ${owner.alone.res.addition.faceRatio})`);
console.log('owner problem CC1=CCCC[C@H]1C: BH2 product', owner.alone.res.pathways.Addition.products.map((p) => `${p.smiles} (${p.rank})`).join(' | '),
  '| full', owner.full.res.pathways.Addition.products.map((p) => `${p.smiles} (${p.rank})`).join(' | '),
  '| faceTier', owner.alone.res.addition.faceTier, 'ratio', owner.alone.res.addition.faceRatio && owner.alone.res.addition.faceRatio.toFixed(2), 'closeCall', owner.alone.res.addition.closeCall);

// ---------- things that must NOT react as an alkene ----------
for (const [label, smi, why] of [['propyne', 'C#CC', 'alkyne_borane_alone'], ['benzene', 'c1ccccc1', 'borane_needs_alkene'], ['toluene', 'Cc1ccccc1', 'borane_needs_alkene'], ['cyclohexane', 'C1CCCCC1', 'borane_needs_alkene']]){
  const r = first(run(smi, ['BH3']));
  ok(r.stop === why, `${label} + BH3: expected stop ${why}, got ${r.stop}`);
  ok(!r.res || !r.res.pathways.Addition, `${label} + BH3: no product`);
}
// the old full sequence on those: still no product
ok(first(run('c1ccccc1', ['BH3·THF; H2O2/OH-'])).stop, 'benzene + full hydroboration still stops');

// ---------- typed sequences ----------
{
  // "1) BH3 2) H2O2, NaOH" is one merged step (the old behaviour); the unmerged pair gives the same final product
  const merged = parseSequence(data.cat, '1) BH3 2) H2O2, NaOH');
  ok(merged.steps.length === 1 && merged.steps[0].reagent.id === 'hydroboration', 'typed "1) BH3 2) H2O2, NaOH" still merges to one hydroboration step');
  const old = first(run('CC1=CCCC[C@H]1C', ['BH3·THF; H2O2/OH-']));
  const viaMerged = runSequence(OCL, M.fromSmiles('CC1=CCCC[C@H]1C'), merged.steps, data);
  ok(viaMerged.steps[0].chosen.product.idcode === old.chosen.product.idcode, 'merged typed sequence gives exactly the old full result');
  // stop after step 1 of the typed pair: BH3 alone
  const alone = runSequence(OCL, M.fromSmiles('CC1=CCCC[C@H]1C'), [step('BH3')], data);
  ok(alone.steps[0].chosen && /B/.test(alone.steps[0].chosen.product.smiles), 'stop after step 1 of "BH3" then "H2O2, NaOH": the borane');
  // BH3 as step 1, then H2O2/NaOH as a separate step meeting the boron product: oxidation, equal to the full result
  const two = runSequence(OCL, M.fromSmiles('CC1=CCCC[C@H]1C'), [step('BH3'), step('H2O2, NaOH')], data);
  ok(!two.stopped && two.steps[1].chosen, `unmerged BH3 then H2O2/NaOH runs both (stopped=${two.stopped})`);
  if (two.steps[1].chosen){
    ok(two.steps[1].chosen.product.idcode === old.chosen.product.idcode,
      `unmerged oxidation gives the full-sequence product (${two.steps[1].chosen.product.smiles} vs ${old.chosen.product.smiles})`);
  }
  // each of the compared substrates, oxidised in a second step, equals the full sequence
  for (const smi of ['C1=CCCCC1', 'CC1=CCCC1', 'C=CC', 'CC1=CCCCC1']){
    const t = runSequence(OCL, M.fromSmiles(smi), [step('BH3'), step('H2O2, NaOH')], data);
    const f = first(run(smi, ['BH3·THF; H2O2/OH-']));
    ok(t.steps[1].chosen && t.steps[1].chosen.product.idcode === f.chosen.product.idcode, `${smi}: oxidising the borane gives the full-sequence product`);
  }
}

// ---------- later steps that meet a boron-containing molecule ----------
{
  const bor = first(run('CC1=CCCCC1', ['BH3'])).chosen.product.mol;
  for (const text of ['NaOEt', 'NaOEt, EtOH', 'HBr', 'H2SO4', 'Br2', 'Br2, H2O', 'BH3', 'O3', 'KOtBu', 'NaCN', 'TsCl, pyridine', 'H2, Pd/C', 'mCPBA', 'NBS, hv', 'OsO4', 'H2O']){
    const s = parseStep(data.cat, text);
    if (s.error){ ok(false, `step "${text}" does not parse: ${s.error}`); continue; }
    const res = predict(OCL, bor, s.reagent, s, data);
    ok(res.notCovered === 'organoborane_substrate', `borane + ${text}: expected "not covered" (organoborane_substrate), got ${res.notCovered || 'a prediction'}`);
  }
  // the oxidation itself, and the odd boranes
  const ox = predict(OCL, bor, findReagent(data.cat, 'H2O2, NaOH'), {}, data);
  ok(!ox.notCovered && ox.pathways.Addition.products[0].smiles.includes('O') && !/B/.test(ox.pathways.Addition.products[0].smiles), 'borane + H2O2/NaOH gives the alcohol');
  const r2bh = predict(OCL, M.fromSmiles('CC1CCCCC1B(C)C'), findReagent(data.cat, 'H2O2, NaOH'), {}, data);
  ok(r2bh.notCovered === 'organoborane_not_simple', `R-B(C)C + H2O2/NaOH: expected organoborane_not_simple, got ${r2bh.notCovered}`);
  // H2O2/NaOH alone on a plain alkene (no boron): still "second half" as before
  const alone = predict(OCL, M.fromSmiles('CC1=CCCCC1'), findReagent(data.cat, 'H2O2, NaOH'), {}, data);
  ok(alone.notCovered === 'workup_alone', `H2O2/NaOH on an alkene (no boron): expected workup_alone, got ${alone.notCovered}`);
}

// ---------- wording: BH3 no longer "needs a second part"; O3 and Hg stay stopped, and accurately ----------
{
  const reasons = data.additions.reasons;
  const o3 = first(run('CC1=CCCCC1', ['O3']));
  ok(o3.stop === 'needs_workup', `O3 alone: expected needs_workup, got ${o3.stop}`);
  const hg = first(run('CC1=CCCCC1', ['Hg(OAc)2, H2O']));
  ok(hg.stop === 'needs_workup', `Hg alone: expected needs_workup, got ${hg.stop}`);
  ok(!/BH₃|BH3/.test(reasons.needs_workup), 'the O3/Hg message no longer mentions BH3 (NaBH₄ is the Hg partner, so only BH₃ is checked)');
  ok(/ozonide/.test(reasons.needs_workup) && /organomercury/.test(reasons.needs_workup), 'the O3/Hg message names what each gives');
  ok(!/never stops/.test(reasons.borane_real_product + reasons.hydroboration_regio_borane), 'BH3 text does not claim the course never stops there');
  ok(/R.BH/.test(reasons.borane_real_product) && /R₂BH/.test(reasons.borane_real_product), 'BH3 note says the real product can go on to R2BH / R3B');
}

// ---------- the close-call flag is structured, not text ----------
{
  const t1 = first(run('CC(C)(C)[C@@H]1CCCC=C1', ['CH3CO3H']));
  ok(t1.res.addition.faceTier === 1 && t1.res.addition.closeCall === false, `peracid on the tBu alkene: tier 1, not a close call (tier ${t1.res.addition.faceTier})`);
  const t2 = first(run('CC1=CCCC[C@H]1C(C)(C)C', ['BH3·THF; H2O2/OH-']));
  ok(t2.res.addition.faceTier === 2 && t2.res.addition.closeCall === true, `A-2i: tier 2 is a close call (tier ${t2.res.addition.faceTier})`);
  ok(t2.res.reasons.includes('face_tier2'), 'A-2i: the face_tier2 reason is still there');
  const flat = first(run('CC1=CCCCC1', ['HBr']));
  ok(!flat.res.addition.closeCall, 'a flat-cation addition (HBr) is not a close call');
  const plain = first(run('CC1=CCCCC1', ['BH3·THF; H2O2/OH-']));
  ok(plain.res.addition.closeCall === false, 'achiral 1-methylcyclohexene: not a close call');
}

for (const f of fails) console.log('FAIL ' + f);
console.log(`${checks - fails.length} of ${checks} checks passed`);
process.exit(fails.length ? 1 : 0);
