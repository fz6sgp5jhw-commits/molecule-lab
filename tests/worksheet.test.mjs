// Study mode worksheets (data/ch7-worksheet.json, data/ch8-10-worksheet.json), Node only: every button's expected answer (from the key)
// must be what the engine really gives, so the guide never shows a result the app doesn't produce.
// One line per failure (see "Saving tokens" in docs/mechanisms-plan.md).
import { readFileSync } from 'node:fs';
import * as OCL from '../openchemlib.js';
import { predictSequence, rankSN1, rankE1, rankAlkenes } from '../predict.js';
import { plan } from '../planner.js';
import { toSteps, validate, groupsOf } from '../worksheet.js';

const here = (p) => new URL(p, import.meta.url).pathname;
OCL.Resources.registerFromNodejs(here('../resources.json'));
const J = (p) => JSON.parse(readFileSync(here(p)));
const data = { rules: J('../data/rules.json'), cat: J('../data/reagents.json'), additions: J('../data/additions.json') };
const study = J('../data/study.json'), mech = J('../data/mech-text.json');
const SHEETS = { ch7: [J('../data/ch7-worksheet.json'), 'Q1,Q2,Q3,Q4,Q5,Q6,Q7,Q8,Q9,Q10,Q11,Q12,Q13'], ch8: [J('../data/ch8-10-worksheet.json'), 'Q1,Q2,Q3,Q4,Q5,Q6,Q9,Q10,Q11'] };
const M = OCL.Molecule;
const idOf = (s) => M.fromSmiles(s).getIDCode();
const fails = [];
const fail = (id, msg) => fails.push(`#${id} ${msg}`);

// structure: ids unique, card ids and glossary terms exist, every action well formed
const cards = new Set([...study.cards.map((c) => c.id)]);
const terms = new Set(Object.keys({ ...mech.glossary, ...study.glossary }));
const RANK = { Alk: rankAlkenes, SN1: rankSN1, E1: rankE1 };
let n = 0;
for (const [sid, [ws, wantGroups]] of Object.entries(SHEETS)){
for (const e of validate(ws, cards, terms)) fail(`${sid} ${e.id}`, e.msg);
if (groupsOf(ws).map((g) => g.id).join() !== wantGroups) fail(`${sid} groups`, `got ${groupsOf(ws).map((g) => g.id)}`);
for (const p of ws.problems) for (const [i, s] of p.steps.entries()){
  const d = s.do, id = `${sid} ${p.id}.${i + 1}`;
  if (!d) continue;
  try {
    if (d.kind === 'rx'){
      n++;
      const steps = toSteps(data.cat, d.steps);
      if (steps.some((x) => !x.reagent)){ fail(id, `unknown reagent in ${JSON.stringify(d.steps)}`); continue; }
      const res = predictSequence(OCL, M.fromSmiles(d.smiles), steps, data);
      if (res.length < steps.length){ fail(id, `stopped after step ${res.length}`); continue; }
      const last = res[res.length - 1], out = last.pathways[d.expect.pw];
      const prod = out && out.products.find((x) => x.idcode === idOf(d.expect.smiles));
      if (!prod) fail(id, `${d.expect.pw}: ${d.expect.smiles} not among [${out ? out.products.map((x) => x.smiles) : 'no pathway'}]`);
      else if (d.expect.rank && prod.rank !== d.expect.rank) fail(id, `${d.expect.pw} ${d.expect.smiles}: expected ${d.expect.rank}, got ${prod.rank}`);
      if (d.watch && (!out || out.lamp === 'none')) fail(id, `watch ${d.watch}: lamp off`);
    } else if (d.kind === 'rank'){
      n++;
      const out = RANK[d.mode](OCL, d.smiles.map((x) => M.fromSmiles(x)));
      const groups = [];
      for (const x of out){
        if (x.place === null){ groups.push('none'); continue; }
        const g = groups.find((y) => y.place === x.place);
        if (g) g.idx.push(x.index); else groups.push({ place: x.place, idx: [x.index] });
      }
      const got = groups.map((g) => g === 'none' ? 'none' : g.idx.sort().join('=')).join(' > ');
      const want = d.expect.order.map((x) => x === null ? 'none' : String(x)).join(' > ');
      if (got !== want) fail(id, `${d.mode} order: expected ${want}, got ${got}`);
    } else if (d.kind === 'plan'){
      n++;
      const r = await plan(OCL, M.fromSmiles(d.a), M.fromSmiles(d.b), data);
      if (r.error){ fail(id, `planner error ${r.error}`); continue; }
      const works = r.works.map((x) => x.id);
      for (const w of d.expect.works) if (!works.includes(w)) fail(id, `expected route ${w} to work, got [${works}]`);
    } else if (['newman', 'chair', 'mol'].includes(d.kind)) M.fromSmiles(d.smiles);
  } catch (err){ fail(id, `threw ${String(err && err.message || err).split('\n')[0]}`); }
}
}

for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `worksheet: ${fails.length} failure(s)` : `worksheet: ${n} checked actions pass`);
process.exit(fails.length ? 1 : 0);
