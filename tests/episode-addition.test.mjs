// Node: the 3D episode of hydroboration–oxidation (episode-addition.js). Checks the story (same frames as the 2D viewer), the geometry
// of each step, and, end to end, that the last frame's 3D atoms really are the engine's product.
import * as OCL from '../openchemlib.js';
import { buildEpisode, Unsupported } from '../episode-core.js';
import { ADD_TEMPLATES } from '../mech-templates.js';
import { readFileSync } from 'node:fs';
const R = new URL('../', import.meta.url).pathname;
OCL.Resources.registerFromNodejs(R + 'resources.json');
const j = (p) => JSON.parse(readFileSync(R + p));
const data = { rules: j('data/rules.json'), cat: j('data/reagents.json'), additions: j('data/additions.json'), texts: j('data/mech-text.json') };
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(...sub(a, b));
const at = (f, id) => [f.atoms[id].x, f.atoms[id].y, f.atoms[id].z];

const ep = await buildEpisode(OCL, data, 'CC1=CCCCC1', 'hydroboration', {});
const F = Object.fromEntries(ep.frames.map((f) => [f.text, f]));
const { a, b, boron, newO, newH } = ep.roles;

// 1. the story is the 2D template's story
{
  const keys = ADD_TEMPLATES.hydroboration.t.frames.map((f) => f.text);
  ok(ep.frames.map((f) => f.text).join() === keys.join(), `3D frames = the 2D template's frames (${ep.frames.length})`);
  const stops = ep.frames.map((f) => f.hill).join();
  ok(stops === 'start,up1,ts1,cation,up2,up2,up2,ts2,end,end,end', `energy stops: valley at the organoborane, second hill at the shift (${stops})`);
  ok(ep.frames.filter((f) => f.ts).map((f) => f.text).join() === 'hb_ts,hb_ox_shift', 'two transition states: the four-centre addition and the 1,2-shift');
  ok(ep.frames.filter((f) => f.key).length === 1 && F.hb_ts.key, 'one key frame: the addition TS');
  ok(ep.frames.every((f) => f.atoms.length === ep.atoms.length && f.caption && f.say), 'every frame has every atom, a caption and words');
  ok(JSON.stringify(JSON.parse(JSON.stringify(ep))).length === JSON.stringify(ep).length, 'the episode is plain JSON (it crosses the worker boundary)');
  ok(/anti-Markovnikov/.test(ep.summary) && /one enantiomer/.test(ep.summary), `summary: ${ep.summary}`);
}
// 2. the steps in 3D
{
  const A = (f) => at(f, a), Bc = (f) => at(f, b);
  // the face normal of the flat C=C (from a, b and a's other neighbour), signed toward the side the engine chose
  const N = (() => {
    const f = F.hb_meet, nb = f.bonds.find((q) => (q.a === a || q.b === a) && q.a !== b && q.b !== b && ep.atoms[q.a].el === 'C' && ep.atoms[q.b].el === 'C');
    const c = at(f, nb.a === a ? nb.b : nb.a), n0 = cross(sub(at(f, b), at(f, a)), sub(c, at(f, a))), l = Math.hypot(...n0);
    const n = n0.map((x) => x / l), side = dot(n, sub(at(F.hb_ts, boron), at(F.hb_ts, a)));
    return side >= 0 ? n : n.map((x) => -x);
  })();
  ok(F.hb_meet.atoms[boron].vis && !F.hb_meet.atoms[newO].vis, 'frame 1: BH₃ shown, the oxidation reagent is not');
  const up = (f, id, ref) => dot(sub(at(f, id), ref), N);
  ok(up(F.hb_meet, boron, A(F.hb_meet)) > 2.5, 'BH₃ comes in over the face the engine chose');
  ok(dist(at(F.hb_ts, boron), A(F.hb_ts)) < 2.4 && dist(at(F.hb_ts, newH), Bc(F.hb_ts)) < 1.8, 'TS: B is close to a and the H close to b');
  ok(up(F.hb_ts, boron, A(F.hb_ts)) > 1.2 && up(F.hb_ts, newH, Bc(F.hb_ts)) > 0.9, 'TS: B and H are on the same face (syn)');
  ok(F.hb_ts.bonds.some((x) => x.state === 'partial'), 'TS: partial bonds');
  const cB = dist(at(F.hb_borane, boron), A(F.hb_borane));
  ok(Math.abs(cB - 1.58) < 0.12, `organoborane: C–B ${cB.toFixed(2)} Å`);
  ok(F.hb_borane.bonds.some((x) => (x.a === a && x.b === boron) || (x.b === a && x.a === boron)) && !F.hb_borane.bonds.some((x) => x.a === boron && x.b === newH || x.b === boron && x.a === newH), 'organoborane: C–B bond, no B–H(transferred) bond');
  // HOO⁻ attacks along B's empty p orbital: perpendicular to the C–B–H plane
  const Bp = at(F.hb_ox_attack, boron), Ho = at(F.hb_ox_attack, ep.atoms.findIndex((x, i) => x.grp === 'reagent' && x.el === 'H' && i > boron && F.hb_ox_attack.bonds.some((q) => (q.a === i && q.b === boron) || (q.b === i && q.a === boron))));
  const pn = cross(sub(A(F.hb_ox_attack), Bp), sub(Ho, Bp)), pu = pn.map((x) => x / Math.hypot(...pn));
  const dir = sub(at(F.hb_ox_attack, newO), Bp), cosv = Math.abs(dot(dir, pu)) / Math.hypot(...dir);
  ok(cosv > 0.85, `O attacks B along the p orbital (cos ${cosv.toFixed(2)} to the plane normal)`);
  ok(dist(at(F.hb_ox_attack, newO), Bp) < dist(at(F.hb_ox_meet, newO), at(F.hb_ox_meet, boron)), 'O is closer to B in the attack frame than in the meeting frame');
  ok(Math.abs(dist(at(F.hb_borate, newO), at(F.hb_borate, boron)) - 1.5) < 0.2 && F.hb_borate.atoms[boron].charge === -1, 'borate: B–O bonded, B is negative');
  const sh = F.hb_ox_shift, ab = dist(at(sh, a), at(sh, boron)), ao = dist(at(sh, a), at(sh, newO));
  ok(ab > 1.5 && ab < 2.5 && ao > 1.5 && ao < 2.5, `1,2-shift TS: the carbon is between B (${ab.toFixed(2)} Å) and O (${ao.toFixed(2)} Å)`);
  ok(sh.arrows.some((x) => x.meaning === 'shift') && sh.tags.some((t) => t.role === 'shift' && t.id === a), 'shift arrow, and the moving carbon is tagged for the player’s close-up');
  const bor = F.hb_borinate;
  ok(Math.abs(dist(at(bor, a), at(bor, newO)) - 1.43) < 0.2 && dist(at(bor, a), at(bor, boron)) > 2.3, 'after the shift: C–O made, B is off the carbon');
  const done = F.add_result;
  ok(!done.atoms[boron].vis && done.bonds.length === ep.frames[10].bonds.length, 'result: boron gone');
  ok(Math.abs(dist(at(done, a), at(done, newO)) - 1.43) < 0.12, 'result: C–OH length');
  ok(up(done, newO, A(done)) > 0.3 && up(done, newH, Bc(done)) > 0.3, 'result: OH and the new H still on the borane’s face (the exact stereo is checked below)');
  // min distance between non-bonded visible atoms in every frame: no atom drawn through another
  let worst = 9, where = '';
  for (const f of ep.frames){
    const vis = f.atoms.map((x, i) => (x.vis ? i : -1)).filter((i) => i >= 0), bonded = new Set(f.bonds.map((q) => [q.a, q.b].sort((m, n) => m - n).join('-')));
    for (let i = 0; i < vis.length; i++) for (let k = i + 1; k < vis.length; k++){
      if (bonded.has([vis[i], vis[k]].sort((m, n) => m - n).join('-'))) continue;
      const d = dist(at(f, vis[i]), at(f, vis[k]));
      if (d < worst){ worst = d; where = `${f.text}: ${ep.atoms[vis[i]].el}${vis[i]}…${ep.atoms[vis[k]].el}${vis[k]}`; }
    }
  }
  ok(worst > 1.05, `no two non-bonded atoms closer than 1.05 Å in any frame (closest ${worst.toFixed(2)} Å: ${where})`);
}
// 3. end to end: the last frame's atoms, read back as a molecule, ARE the engine's product (ID code)
{
  const f = F.add_result, vis = f.atoms.map((x, i) => (x.vis ? i : -1)).filter((i) => i >= 0), map = new Map(vis.map((id, k) => [id, k]));
  const lines = ['', '  ml-test             3D', '', `${String(vis.length).padStart(3)}${String(f.bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`];
  for (const id of vis) lines.push(`${f.atoms[id].x.toFixed(4).padStart(10)}${f.atoms[id].y.toFixed(4).padStart(10)}${f.atoms[id].z.toFixed(4).padStart(10)} ${ep.atoms[id].el.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`);
  for (const q of f.bonds) lines.push(`${String(map.get(q.a) + 1).padStart(3)}${String(map.get(q.b) + 1).padStart(3)}${String(q.order).padStart(3)}  0`);
  lines.push('M  END');
  const m = OCL.Molecule.fromMolfile(lines.join('\n'));
  m.ensureHelperArrays(OCL.Molecule.cHelperParities);
  // compare the stereo SMILES (the engine's ID code also carries the "racemic" mark, which 3D coordinates cannot)
  const want = OCL.Molecule.fromIDCode(ep.product.idcode); want.ensureHelperArrays(OCL.Molecule.cHelperParities);
  m.removeExplicitHydrogens && m.removeExplicitHydrogens();
  ok(m.toIsomericSmiles() === want.toIsomericSmiles(), `the last frame, read back from its 3D coordinates, is exactly the engine’s product incl. stereo (${m.toIsomericSmiles()})`);
}
// 4. other substrates, and what is not supported says so
{
  const e2 = await buildEpisode(OCL, data, 'CCC=C', 'hydroboration', {});
  ok(e2.frames.length === 11 && /butan-1-ol/.test(e2.summary), `1-butene (acyclic) builds too: ${e2.product.name}`);
  const e3 = await buildEpisode(OCL, data, 'C1=CCCCC1', 'hydroboration', {});
  ok(e3.frames.length === 11 && /cyclohexanol/.test(e3.summary), 'cyclohexene builds too');
  let msg = ''; try { await buildEpisode(OCL, data, 'CC1=CCCCC1', 'HBr', {}); } catch (e) { msg = e instanceof Unsupported ? e.message : 'WRONG ' + e.message; }
  ok(/starts with hydroboration/.test(msg), `HBr addition: Unsupported with a plain reason (${msg.slice(0, 70)})`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
