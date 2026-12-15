// Ch 8 addition card, wired up in the real page (fake PubChem/OPSIN). DOM text only.
// 1-methylcyclopentene + HBr → one Addition lamp (no SN/E lamps), Intermediate / Regiochemistry / Stereospecific lines,
// product 1-bromo-1-methylcyclopentane; then Br₂ → Racemic? Y; then 3-tBu-cyclohexene + mCPBA → Face computed (S2); Br₂/hν on methylcyclohexane and Rank radicals (S3).
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:8765/';
let fails = 0, checks = 0, lastOk = '';
const ok = (cond, label) => { checks++; lastOk = label; if (!cond){ console.log('FAIL ' + label); fails++; } };
const cors = { 'access-control-allow-origin': '*' };

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
await ctx.route(/pubchem\.ncbi\.nlm\.nih\.gov/, (route) => route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"Fault":{"Code":"PUGREST.NotFound"}}' }));
const opsin = { '1-bromo-1-methylcyclopentane': 'CC1(Br)CCCC1' };
await ctx.route(/(ebi\.ac\.uk\/opsin|opsin\.ch\.cam\.ac\.uk)/, (route) => {
  const smi = opsin[decodeURIComponent(route.request().url().split('/').pop().replace(/\.json$/, ''))];
  return route.fulfill({ status: smi ? 200 : 404, contentType: 'application/json', headers: cors, body: JSON.stringify(smi ? { status: 'SUCCESS', smiles: smi } : { status: 'FAILURE', smiles: '' }) });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.setDefaultTimeout(5000);
const text = (s) => page.textContent(s);

try {
  await page.goto(BASE);
  await page.waitForSelector('#boot', { state: 'detached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('#rxReagentChips .chip').length > 0, null, { timeout: 10000 });
  await page.click('.apptab[data-app="rx"]');
  await page.fill('#nameInput', 'CC1=CCCC1');
  await page.click('#nameBtn');
  await page.waitForFunction(() => window.getComputedStyle(document.querySelector('#rxWin')).display !== 'none', null, { timeout: 10000 });
  await page.fill('#rxReagentInput', 'HBr'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForSelector('#rxOut:not([hidden])');
  const lamps = await page.$$eval('#rxLamps .lamp', (l) => l.map((x) => `${x.dataset.pw}:${x.className}`));
  ok(lamps.join() === 'Addition:lamp major', `one Addition lamp, lit (got ${lamps.join()})`);
  await page.waitForFunction(() => /1-bromo-1-methylcyclopentane/.test(document.querySelector('#rxCards').textContent), null, { timeout: 10000 });
  const card = await text('#rxCards .rx-card');
  ok(/Intermediate\s*carbocation/.test(card), 'card: Intermediate carbocation');
  ok(/Regiochemistry\s*Markovnikov/.test(card), 'card: Regiochemistry Markovnikov');
  ok(/Stereospecific\?\s*N/.test(card), 'card: Stereospecific? N');
  ok(!!(await page.$('#rxCards .rx-watch')), 'addition card has a ▶ Watch button (S4 viewer)');
  ok(/addition/i.test(await text('#rxPath')), 'decision path names the addition');
  // a 390 px phone: no sideways scrolling
  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), '390 px: no sideways scroll');
  await page.setViewportSize({ width: 1280, height: 900 });
  // Br₂ (S2): anti addition built in 3D → Racemic? Y, halonium, no "not built" note
  await page.fill('#rxReagentInput', 'Br2'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForFunction(() => /Racemic\?/.test(document.querySelector('#rxCards').textContent), null, { timeout: 15000 });
  const br = await text('#rxCards .rx-card');
  ok(/halonium/.test(br) && /Racemic\?\s*Y/.test(br), 'Br₂: halonium card, Racemic? Y');
  ok(!/isn’t built yet/.test(await text('#rxNotes')), 'Br₂: no "not built yet" note');
  // a face decided from the 3D shape: 3-tBu-cyclohexene + mCPBA → one major epoxide, Face computed, one stereoisomer
  await page.fill('#nameInput', 'CC(C)(C)[C@@H]1CCCC=C1');
  await page.click('#nameBtn');
  await page.waitForTimeout(500);
  await page.fill('#rxReagentInput', 'mCPBA'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForFunction(() => /Face/.test(document.querySelector('#rxCards').textContent), null, { timeout: 20000 });
  const ep = await text('#rxCards .rx-card');
  ok(/major/.test(ep) && /computed from the 3D shape/.test(ep) && /one stereoisomer/.test(ep), 'mCPBA on 3-tBu-cyclohexene: major, Face computed, one stereoisomer');
  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), '390 px with the stereo card: no sideways scroll');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.fill('#nameInput', 'CCO'); await page.click('#nameBtn'); await page.waitForTimeout(500);
  ok((await page.evaluate(() => [...document.querySelectorAll('#rxReagentChips .chip-add')].every((b) => b.hidden || b.offsetParent === null))), 'ethanol (no C=C): the addition chips are hidden');
  // steps added one by one: Hg(OAc)2 then NaBH4 is ONE oxymercuration step (it used to stop at step 1 with "not covered yet")
  await page.fill('#nameInput', 'C=Cc1ccccc1'); await page.click('#nameBtn'); await page.waitForTimeout(500);
  await page.fill('#rxReagentInput', 'Hg(OAc)2, H2O/THF'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxSteps button:has-text("Add step"), #rxSteps button:has-text("Step 2")');
  await page.fill('#rxReagentInput', 'NaBH4'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForTimeout(4000);
  const hg = (await text('#rxOut')).replace(/\s+/g, ' ');
  ok(!/not covered yet|stopped/.test(hg) && /1-phenylethanol/.test(hg), `Hg(OAc)2 then NaBH4 as two steps: one oxymercuration step with the Markovnikov alcohol (${hg.slice(0, 140)})`);
  // ozonolysis added one step at a time (the problem's right-hand branch: 1. O3  2. (CH3)2S on 2-methylpent-2-ene): one step, two carbonyls
  await page.fill('#nameInput', 'CCC=C(C)C'); await page.click('#nameBtn'); await page.waitForTimeout(500);
  await page.fill('#rxReagentInput', 'O3'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxSteps button:has-text("Add step"), #rxSteps button:has-text("Step 2")');
  await page.fill('#rxReagentInput', '(CH3)2S'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForTimeout(4000);
  const oz = (await text('#rxOut')).replace(/\s+/g, ' ');
  ok(!/not covered yet|stopped|not run/.test(oz) && /propanal/i.test(oz) && /propan-2-one|acetone/i.test(oz), `O3 then (CH3)2S as two steps: propanal and acetone (${oz.slice(0, 160)})`);
  ok(await page.locator('#rxCards .rx-card').count() >= 1, 'ozonolysis: result card(s) shown');
  const ozEp = await page.evaluate(() => [...document.querySelectorAll('#rxCards .rx-ep')].map((b) => b.disabled));
  ok(ozEp.every((d) => d), `ozonolysis: ▶ 3D is shown disabled for now (${JSON.stringify(ozEp)})`);
  // the three-step problem: cyclohexanol, 1) PBr3, DMF  2) NaH, heat  3) Br2, H2O  (NaH was not in the reagent list: the chain stopped at step 2)
  await page.fill('#nameInput', 'OC1CCCCC1'); await page.click('#nameBtn'); await page.waitForTimeout(500);
  await page.fill('#rxReagentInput', '1) PBr3, DMF 2) NaH, heat 3) Br2, H2O'); await page.press('#rxReagentInput', 'Enter');
  await page.waitForTimeout(500);
  ok(await page.locator('#rxSteps button[aria-pressed]').count() === 3, 'three-step line: three steps are set (NaH is a known reagent)');
  await page.click('#rxPredict');
  await page.waitForTimeout(5000);
  const chain3 = (await text('#rxOut')).replace(/\s+/g, ' ');
  ok(!/not covered yet|stopped|not run/.test(chain3) && /2-bromocyclohexan-1-ol/i.test(chain3), `cyclohexanol → bromocyclohexane → cyclohexene → 2-bromocyclohexan-1-ol runs to the end (${chain3.slice(0, 160)})`);
  while (await page.locator('#rxSteps button:has-text("Remove step")').count()) await page.locator('#rxSteps button:has-text("Remove step")').first().click();  // back to one step for the checks below
  // hydroboration: the product is drawn with wedges and hashes and says which groups share a face; the mechanism no longer hides the intermediate
  await page.fill('#nameInput', 'CC1=CCCCC1');
  await page.click('#nameBtn');
  await page.waitForTimeout(500);
  // the phone route: no typing, the addition chips appear because the molecule has a C=C, and tapping one sets the reagent
  const addChips = () => page.evaluate(() => [...document.querySelectorAll('#rxReagentChips .chip-add')].map((b) => ({ t: b.textContent, shown: !b.hidden && b.offsetParent !== null })));
  const ch = await addChips();
  ok(ch.length >= 4 && ch.every((c) => c.shown) && ch.some((c) => /BH₃·THF; H₂O₂/.test(c.t)), `alkene loaded: addition chips are shown (${ch.map((c) => c.t).join(' | ')})`);
  await page.click('#rxReagentChips .chip-add:has-text("BH₃·THF; H₂O₂")');
  ok(/BH₃·THF; H₂O₂/.test(await page.inputValue('#rxReagentInput')), 'tapping the hydroboration chip fills the reagent');
  await page.click('#rxPredict');
  await page.waitForFunction(() => /same face/.test(document.querySelector('#rxCards').textContent), null, { timeout: 20000 });
  const hb = (await text('#rxCards .rx-card')).replace(/\s+/g, ' ');
  ok(/CH₃ is (wedged|hashed)/.test(hb) && /new H and new OH are (wedged|hashed)/.test(hb) && /syn addition/.test(hb), `hydroboration card: caption names the faces (${hb.slice(hb.indexOf('CH₃'), hb.indexOf('CH₃') + 120)})`);
  ok(/One enantiomer is drawn/.test(hb), 'hydroboration card: says one enantiomer is drawn (racemic)');
  const drawn = await page.$$eval('#rxCards .rx-draw.face svg', (s) => s.map((x) => ({ red: /rgb\(255,0,0\)/.test(x.outerHTML), wedges: x.querySelectorAll('polygon, path').length, hs: [...x.querySelectorAll('text')].filter((t) => t.textContent === 'H').length })));
  ok(drawn.length === 1 && drawn[0].red && drawn[0].hs >= 2, `hydroboration card: the drawing has the new groups in red and an explicit H (${JSON.stringify(drawn)})`);
  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), '390 px with the face drawing: no sideways scroll');
  await page.setViewportSize({ width: 1280, height: 900 });
  // an addition that isn't drawn this way keeps the plain drawing
  await page.fill('#rxReagentInput', 'HBr'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForFunction(() => /Markovnikov product|1-bromo-1-methylcyclohexane/.test(document.querySelector('#rxCards').textContent), null, { timeout: 20000 });
  ok((await page.$$('#rxCards .rx-draw.face')).length === 0, 'HBr card: no face drawing (only hydroboration so far)');
  // S3: radical bromination of an alkane, and the radical ranking
  await page.fill('#nameInput', 'CC1CCCCC1');
  await page.click('#nameBtn');
  await page.waitForTimeout(500);
  await page.fill('#rxReagentInput', 'Br2, hv'); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForFunction(() => /radical/.test(document.querySelector('#rxCards').textContent), null, { timeout: 10000 });
  const rad = await text('#rxCards .rx-card');
  ok(/major/.test(rad) && /3° C–H/.test(rad) && /weakest/.test(rad), 'Br₂/hν on methylcyclohexane: major product from the 3° C–H');
  await page.fill('#nameInput', '[CH2]C.C[C](C)C.[CH2]C=C');
  await page.click('#nameBtn');
  await page.waitForFunction(() => !document.querySelector('#rxRank').hidden, null, { timeout: 10000 });
  await page.click('#rxRankRad');
  ok(/1.*allylic.*2.*3° radical.*3.*1° radical/s.test(await text('#rxRankList')), 'ranking mode: radicals allylic > 3° > 1°');
} catch (e) {
  ok(false, 'test crashed after "' + lastOk + '": ' + e.message.split('\n').slice(0, 6).join(' | '));
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? `${fails} of ${checks} checks failed` : `addition-ui: ${checks} checks passed`);
process.exit(fails ? 1 : 0);
