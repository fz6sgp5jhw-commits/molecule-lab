// Alkynes, dienes and two-molecule reactions in the real page (T8: the lessons' chemistry, now in the Lab too).
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:8765/';
let fails = 0, checks = 0, lastOk = '';
const ok = (cond, label) => { checks++; lastOk = label; if (!cond){ console.log('FAIL ' + label); fails++; } };
const cors = { 'access-control-allow-origin': '*' };

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
await ctx.route(/pubchem\.ncbi\.nlm\.nih\.gov/, (route) => route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"Fault":{"Code":"PUGREST.NotFound"}}' }));
await ctx.route(/(ebi\.ac\.uk\/opsin|opsin\.ch\.cam\.ac\.uk)/, (route) => route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"status":"FAILURE","smiles":""}' }));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.setDefaultTimeout(8000);
const text = (s) => page.textContent(s);
const count = (s) => page.locator(s).count();

async function setup(smiles, reagent){
  const prev = await text('#rxFactList').catch(() => '');
  await page.fill('#nameInput', smiles); await page.click('#nameBtn');
  await page.waitForFunction((p) => document.querySelector('#rxFactList').textContent !== p, prev, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.fill('#rxReagentInput', reagent); await page.press('#rxReagentInput', 'Enter');
  await page.click('#rxPredict');
  await page.waitForFunction(() => document.querySelector('#rxCards .rx-watch'), null, { timeout: 25000 });
}
// open the first card's mechanism, then walk every frame: overlap check + onFrame(i, dialog text)
async function watch(label, onFrame, nth = 0){
  await page.locator('#rxCards .rx-watch').nth(nth).click();
  await page.waitForSelector('#mechDialog');
  const seen = [];
  for (let i = 0; i < 30; i++){
    const t = await text('#mechDialog .mv-text');
    seen.push(t);
    ok(!/missing text/.test(t), `${label} step ${i + 1}: has its text`);
    const o = await page.evaluate(() => window.__mvOverlaps());
    ok(!o.length, `${label} step ${i + 1}: labels clear of each other and of bonds${o.length ? ' (' + o.slice(0, 3).join(', ') + ')' : ''}`);
    if (onFrame) await onFrame(i, t);
    if (await page.isDisabled('.mv-next')) break;
    await page.click('.mv-next');
  }
  return seen.join(' ¦ ');
}
const fish = () => count('.mv-svg path.mv-arrow[data-kind="fishhook"]');

try {
  await page.goto(BASE);
  await page.waitForSelector('#boot', { state: 'detached', timeout: 20000 });
  await page.addScriptTag({ path: new URL('./overlaps.js', import.meta.url).pathname });
  await page.evaluate(() => { try { localStorage.setItem('ml-mech-quiz', '0'); } catch {} });
  await page.waitForFunction(() => document.querySelectorAll('#rxReagentChips .chip').length > 0, null, { timeout: 10000 });
  await page.click('.apptab[data-app="rx"]');

  // ---------- alkynes, dienes, NaNH₂ (pisystems.js): each template opens from the card's ▶ Watch button ----------
  const CASES = [
    ['CCC#C', 'HBr', 'alkyne + HBr'],
    ['CC#CC', 'Br2', 'alkyne + Br₂'],
    ['CC#CC', 'H2, Lindlar', 'Lindlar'],
    ['CC#CC', 'Na, NH3', 'dissolving metal'],
    ['CCC#C', 'HgSO4, H3O+', 'alkyne hydration'],
    ['CCC(Br)CBr', 'NaNH2; H2O', 'double elimination'],
    ['C=CC=C', 'HBr', 'diene + HBr'],
    ['CC(C)=C', 'BH3', 'BH₃ alone'],
  ];
  for (const [smiles, reagent, label] of CASES){
    await setup(smiles, reagent);
    const all = await watch(label);
    ok(all.split(' ¦ ').length >= 3, `${label}: the mechanism has steps`);
    ok(!/\{\w+\}/.test(all), `${label}: every blank in the words is filled in`);
  }

  // ---------- two molecules that react with each other keep the reagent box ----------
  await setup('C=CC=C.C=CC=O', 'heat');
  ok(await page.isVisible('#rxMain') && await page.isVisible('#rxRank'), 'diene + dienophile: reagent box and ranking both show');
  ok(/diene and a dienophile/.test(await text('#rxRankNote')), 'diene + dienophile: the note says they can react');
  let all = await watch('Diels–Alder');
  ok(all.split(' ¦ ').length >= 3, 'Diels–Alder: the mechanism has steps');

  await setup('CC#C.CCBr', 'NaNH2');
  all = await watch('acetylide + CH₃CH₂Br');
  ok(/terminal H/.test(all), 'acetylide: the first page says NaNH₂ takes the terminal H');
  ok(/RC≡C⁻/.test(all), 'acetylide: the nucleophile in the SN2 is the acetylide');

  // two molecules with nothing to do with each other: ranking only, as before
  await page.fill('#nameInput', 'CCBr.CC(C)Br'); await page.click('#nameBtn');
  await page.waitForFunction(() => document.querySelector('#rxMain').hidden, null, { timeout: 8000 });
  ok(await page.isVisible('#rxRank'), 'two alkyl halides: ranking mode only');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) {
  ok(false, 'test crashed after "' + lastOk + '": ' + e.message.split('\n').slice(0, 6).join(' | '));
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? `${fails} of ${checks} checks failed` : `pi-ui: ${checks} checks passed`);
process.exit(fails ? 1 : 0);
