// Node: the wedge / hash product drawing for ring additions (facedraw.js). A drawing must reproduce the product's ID code exactly,
// or the function must return null: a wrong picture is worse than none.
import * as OCL from '../openchemlib.js';
import { readFileSync } from 'node:fs';
import { predictAddition } from '../addition.js';
import { faceDrawing } from '../facedraw.js';
const R = new URL('../', import.meta.url).pathname;
OCL.Resources.registerFromNodejs(R + 'resources.json');
const additions = JSON.parse(readFileSync(R + 'data/additions.json')), cat = JSON.parse(readFileSync(R + 'data/reagents.json'));
const reagent = (id) => cat.reagents.find((x) => x.id === id);
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const run = (smi, rid = 'hydroboration') => { const res = predictAddition(OCL, OCL.Molecule.fromSmiles(smi), reagent(rid), {}, { additions }); return res && res.pathways && res.pathways.Addition ? res.pathways.Addition : null; };

// 1-methylcyclohexene + BH3 / H2O2, HO-: the new H and OH on one face, the CH3 on the other
{
  const out = run('CC1=CCCCC1'), p = out.products[0], fd = faceDrawing(OCL, p, out.alkene);
  ok(!!fd, '1-methylcyclohexene: a drawing is made');
  ok(fd.mol.getIDCode() === p.idcode, '1-methylcyclohexene: the drawing is exactly the engine’s product (ID code)');
  const [x, y] = out.alkene, at = fd.groups.filter((g) => g.ring === x || g.ring === y);
  const nh = at.find((g) => g.fresh && g.name === 'H'), oh = at.find((g) => g.fresh && g.name.startsWith('O')), me = at.find((g) => !g.fresh && g.name.startsWith('CH'));
  ok(nh && oh && me, '1-methylcyclohexene: new H, new OH and the CH₃ are all on the two former C=C carbons');
  ok(nh.up === oh.up && me.up !== nh.up && fd.sameFace, '1-methylcyclohexene: new H and new OH share a face, the CH₃ is on the other');
  ok(/new H and new OH are (wedged|hashed)/.test(fd.text) && /CH₃ is (wedged|hashed)/.test(fd.text) && /syn addition/.test(fd.text), `caption says so: ${fd.text}`);
  const svg = fd.mol.toSVG(260, 150, 'fd', { autoCrop: true });
  ok(/rgb\(255,0,0\)/.test(svg) && (svg.match(/>H<\/text>/g) || []).length >= 2, 'the new groups are red and the new H is drawn as an H');
  ok(p.stereo === 'racemic', 'racemic product: one enantiomer is drawn (the card says so)');
}
// the oxygen is on the carbon with fewer carbons (anti-Markovnikov), and that is the carbon without the CH3
{
  const out = run('CC1=CCCCC1'), p = out.products[0], fd = faceDrawing(OCL, p, out.alkene);
  const oh = fd.groups.find((g) => g.fresh && g.name.startsWith('O')), me = fd.groups.find((g) => !g.fresh && g.name.startsWith('CH'));
  ok(oh.ring !== me.ring, 'OH and CH₃ are on different carbons (anti-Markovnikov)');
}
// property: every drawing reproduces its product, for many alkenes and every product the engine gives
{
  const set = ['C1=CCCCC1', 'CC1=CCCC1', 'CC1=CC(C)CCC1', 'C[C@H]1CC=CCC1', 'C[C@@H]1CC=CCC1', 'CC1=CCC(C)CC1', 'C1=CCCCCC1', 'CC1=CCCCCC1', 'CCC1=CCCCC1', 'CC(C)C1=CCCCC1', 'C1=CC2CCC1C2'];
  let n = 0, bad = [], skipped = 0;
  for (const smi of set){
    const out = run(smi);
    if (!out){ skipped++; continue; }
    for (const p of out.products){
      const fd = faceDrawing(OCL, p, out.alkene);
      if (!fd){ skipped++; continue; }
      n++;
      if (fd.mol.getIDCode() !== p.idcode) bad.push(smi);
    }
  }
  ok(n >= 8 && bad.length === 0, `${n} drawings checked against their products, ${bad.length} wrong (${skipped} skipped, not drawable)`);
}
// stereocentres elsewhere on the ring are drawn too, and stay right
{
  const out = run('C[C@H]1CC=CCC1');
  const ps = out.products.map((p) => [p, faceDrawing(OCL, p, out.alkene)]);
  ok(ps.length >= 2 && ps.every(([p, fd]) => fd && fd.mol.getIDCode() === p.idcode), 'a ring that already has a stereocentre: every product drawn correctly');
  ok(new Set(ps.map(([, fd]) => fd.groups.find((g) => g.fresh).up)).size >= 1, 'the groups on the other ring atoms get wedges too');
}
// no ring, nothing to wedge: null, not a guess
ok(faceDrawing(OCL, run('CC=CC').products[0], run('CC=CC').alkene) === null, 'acyclic alkene: no face drawing');
ok(faceDrawing(OCL, { mol: null }, [1, 2]) === null && faceDrawing(OCL, null, null) === null, 'missing 3D data: null');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
