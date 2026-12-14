// Playwright: the Chirality row in the Molecule tab's facts (chirality.js).
import { chromium } from 'playwright';
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const [vw, tag] of [[{ width: 1280, height: 900 }, 'desk'], [{ width: 390, height: 844 }, 'phone']]){
  const ctx = await b.newContext({ viewport: vw });
  await ctx.route(/pubchem|opsin/, r => r.abort());
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.BASE_URL || 'http://localhost:8765/'); await p.waitForSelector('#boot', { state: 'detached' });
  const load = async (smi) => { await p.fill('#nameInput', smi); await p.click('#nameBtn'); await p.waitForFunction(() => !document.querySelector('#facts').hidden && document.querySelector('#fChiral').textContent.length > 0, null, { timeout: 15000 }); await p.waitForTimeout(150); };
  const chiral = async () => (await p.textContent('#fChiral')).replace(/\s+/g, ' ');
  await load('Cl[C@H]1C[C@@H](Cl)C[C@H](Cl)C1');
  ok(/Achiral \(meso\)\./.test(await chiral()) && /mirror plane passes through C3, C7, Cl8/.test(await chiral()), `${tag}: 1,3,5-trichlorocyclohexane is meso, plane atoms named`);
  await load('Cl[C@H]1CC[C@H](Cl)C[C@@H]1Cl');
  ok(/Chiral\./.test(await chiral()) && /Ring groups at 1,2,4/.test(await chiral()) && /no mirror symmetry is possible/.test(await chiral()), `${tag}: 1,2,4-trichloro is chiral, pattern shown`);
  await load('CC[C@H](C)[C@H](C)CC');
  ok(/Achiral \(meso\)/.test(await chiral()) && /middle of the C3–C5 bond/.test(await chiral()), `${tag}: meso-3,4-dimethylhexane`);
  await load('CN1[C@H]2CC[C@@H]1[C@H]([C@H](C2)OC(=O)c1ccccc1)C(=O)OC');
  ok(/4 stereocentres/.test(await p.textContent('#fChiral details summary')), `${tag}: cocaine summary says 4 stereocentres`);
  await p.click('#fChiral details summary');
  const rows = await p.$$eval('#fChiral table tbody tr', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(rows.length === 4 && rows.every(r => /\b[RS]\b/.test(r)) && rows.filter(r => /bridgehead/.test(r)).length === 2, `${tag}: four rows with R/S, two bridgeheads: ${JSON.stringify(rows)}`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no sideways scroll`);
  await load('CC1CCCC(C)C1');
  ok(/Can’t tell yet/.test(await chiral()) && /no configuration/.test(await chiral()), `${tag}: no configuration drawn → says so`);
  await load('CCCC');
  ok(/No stereocentres: achiral/.test(await chiral()), `${tag}: butane`);
  ok(errs.length === 0, `${tag}: no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
