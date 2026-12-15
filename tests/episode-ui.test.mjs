// ▶ 3D on a Reactions result card: Q5 (3,4-dimethylpentan-2-ol + H2SO4, heat) → the E1 major card → "Building 3D…" in a Web Worker →
// the 3D episode window → step to the key frame (the hydride shift) → its caption. Then the same at 390 px, Cancel, and the disabled button on an addition card.
// Building takes tens of seconds (it generates conformers), so the waits are long. EP_SHOTS=<dir> saves review screenshots there.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:8765/';
const SHOTS = process.env.EP_SHOTS || '';
let fails = 0, checks = 0;
const ok = (cond, label) => { checks++; if (!cond){ console.log('FAIL ' + label); fails++; } };
const cors = { 'access-control-allow-origin': '*' };
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });

async function session(width, height, tag){
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: tag === 'phone' ? 2 : 1 });
  await ctx.route(/pubchem\.ncbi\.nlm\.nih\.gov/, (r) => r.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"Fault":{"Code":"PUGREST.NotFound"}}' }));
  await ctx.route(/(ebi\.ac\.uk\/opsin|opsin\.ch\.cam\.ac\.uk)/, (r) => r.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"status":"FAILURE","smiles":""}' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|GL Driver|GPU stall/.test(m.text())) errors.push(m.text()); });
  page.setDefaultTimeout(8000);
  await page.goto(BASE + '#reactions');
  await page.waitForSelector('#boot', { state: 'detached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('#rxReagentChips .chip').length > 0, null, { timeout: 10000 });
  return { ctx, page, errors };
}
async function predict(page, smiles, reagent, heat){
  await page.fill('#nameInput', smiles);
  await page.click('#nameBtn');
  await page.waitForFunction(() => /alcohol|OH|alkene|halide|Br/.test(document.querySelector('#rxFactList').textContent), null, { timeout: 10000 });
  await page.fill('#rxReagentInput', reagent);
  await page.press('#rxReagentInput', 'Enter');
  if (heat && (await page.getAttribute('#rxHeat', 'aria-pressed')) !== 'true') await page.click('#rxHeat');
  await page.click('#rxPredict');
  await page.waitForSelector('#rxCards .rx-card');
}

// start a glide to frame index `to` (0-based) and sample the picture while it runs: the fraction of pixels that are not background, each time
const glideSamples = (page, to, ms) => page.evaluate(async ({ to, ms }) => {
  const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep;
  const out = [];
  ep.go(to);
  const t0 = performance.now();
  while (performance.now() - t0 < ms){
    const img = new Image();
    img.src = ep.viewer.pngURI();
    await img.decode();
    const c = document.createElement('canvas'); c.width = 120; c.height = 70;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 120, 70);
    const d = g.getImageData(0, 0, 120, 70).data;
    let on = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 14) + Math.abs(d[i + 1] - 21) + Math.abs(d[i + 2] - 29) > 30) on++;
    out.push(on / (120 * 70));
    await new Promise((r) => setTimeout(r, 50));
  }
  return out;
}, { to, ms });
const plainWords = (texts) => texts.filter((t) => /C\u03b1|\u03b2|\bNu\b|\bLG\b/.test(t));
const allWords = (page) => page.evaluate(() => { const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep; return ep.frames.flatMap((f) => [f.caption, ...f.tags.map((t) => t.text), ...f.arrows.map((a) => a.label)]); });

for (const [w, h, tag] of [[1280, 900, 'desktop'], [390, 844, 'phone']]){
  const { ctx, page, errors } = await session(w, h, tag);
  try {
    await predict(page, 'CC(C)C(C)C(C)O', 'H2SO4', true);
    const e1 = page.locator('#rxCards .rx-card', { has: page.locator('.rx-cardh b', { hasText: /^E1$/ }) }).filter({ has: page.locator('.rx-rank.major') }).first();
    ok(await e1.count() === 1, `${tag}: an E1 major card`);
    ok(await e1.locator('.rx-ep').count() === 1 && await e1.locator('.rx-watch').count() === 1, `${tag}: ▶ 3D sits beside ▶ Watch`);
    if (SHOTS){ await page.locator('#rxCards').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/reactions-3d-button-${tag}.png` }); }
    await e1.locator('.rx-ep').click();
    await page.waitForSelector('#mechWin:not([hidden]) .ep-loading');
    ok(/Building 3D/.test(await page.textContent('#mechMount')), `${tag}: shows "Building 3D…" while it works`);
    await page.waitForSelector('#mechMount[data-ep-ready="1"] .ep .ep-strip .ep-chip', { timeout: 180000 });
    ok(/E1 in 3D/.test(await page.textContent('#mechTitle')), `${tag}: window title`);
    const n = await page.locator('#mechMount .ep .ep-strip .ep-chip').count();
    ok(n === 14, `${tag}: 14 frames, as the 2D viewer (${n})`);
    ok(await page.locator('#mechMount .ep .ep-key').count() >= 1 && /rich/.test(await page.textContent('#mechMount .ep .ep-stage')), `${tag}: colour key`);
    const vh = await page.evaluate(() => { const v = document.querySelector('#mechMount .ep-view'); return v ? v.clientHeight : -1; });
    ok(vh > 200, `${tag}: the 3D picture has room (${vh}px high)`);
    // step to the key frame (the hydride shift)
    await page.locator('#mechMount .ep .ep-keyed').dispatchEvent('click'); // the strip is busy drawing thumbnails: a plain click waits for it
    await page.waitForFunction(() => /moving H jumps/i.test(document.querySelector('#mechMount .ep .ep-cap').textContent), null, { timeout: 10000 });
    ok(/The moving H jumps to C/.test(await page.textContent('#mechMount .ep .ep-cap')), `${tag}: key-frame caption`);
    ok(/step 8 of 14/.test(await page.textContent('#mechMount .ep .ep-count')), `${tag}: key frame is step 8`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `${tag}: no sideways scroll (${over}px)`);
    await page.waitForTimeout(1500);
    if (SHOTS){ await page.locator('#mechWin').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/episode-window-shift-${tag}.png` }); }
    // atom labels (Key atoms is the default), the arrow legend, fast clicking, and the remembered label choice
    const setLab = (v) => page.evaluate((v) => { const sel = document.querySelector('#mechMount .ep .lab'); sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }, v).then(() => page.waitForTimeout(1500));
    // the 1,2-shift close-up: the shifting H and both carbons sit in the middle of the picture, and the carbons are further apart on screen than in step 6
    const shiftView = (idx) => page.evaluate((idx) => {
      const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep;
      const f = ep.frames[7];
      const ar = f.arrows.find((a) => a.meaning === 'shift');
      const sh = f.tags.find((t) => t.role === 'shift').id;
      const ids = [...new Set([...ar.from.bond, ar.to.atom])].filter((x) => x !== sh);
      const fr = ep.frames[idx];
      const pts = ep.viewer.modelToScreen([sh, ...ids].map((id) => ({ x: fr.atoms[id].x, y: fr.atoms[id].y, z: fr.atoms[id].z })));
      const v = document.querySelector('#mechMount .ep-view');
      const box = v.querySelector('canvas').getBoundingClientRect(); // modelToScreen answers in page coordinates
      pts.forEach((p) => { p.x -= box.left + scrollX; p.y -= box.top + scrollY; });
      return { pts: pts.map((p) => [p.x / v.clientWidth, p.y / v.clientHeight]), gap: Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y) / v.clientWidth };
    }, idx);
    const at8 = await shiftView(7);
    ok(at8.pts.every(([x, y]) => x > 0.2 && x < 0.8 && y > 0.2 && y < 0.8), `${tag}: step 8 close-up keeps the shifting H and both carbons in the middle of the picture (${JSON.stringify(at8.pts.map((p) => p.map((v) => +v.toFixed(2))))})`);
    await page.evaluate(() => [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.go(5));
    await page.waitForFunction(() => /step 6 of/.test(document.querySelector('#mechMount .ep .ep-count').textContent), null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    const at6 = await shiftView(5);
    ok(at8.gap > at6.gap * 1.3, `${tag}: the two carbons are further apart on screen in step 8 (${at8.gap.toFixed(2)}) than in step 6 (${at6.gap.toFixed(2)})`);
    await page.evaluate(() => [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.go(7));
    await page.waitForFunction(() => /step 8 of/.test(document.querySelector('#mechMount .ep .ep-count').textContent), null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    const labels = () => page.evaluate(() => [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.st.labelTexts);
    await page.waitForFunction(() => [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.st.labelTexts.length > 0, null, { timeout: 10000 });
    const key = await labels();
    ok(key.includes('moving H'), `${tag}: Key atoms labels include "moving H" (${key.join(', ')})`);
    ok(plainWords(key).length === 0 && plainWords(await allWords(page)).length === 0, `${tag}: no Cα, β, Nu or LG in any caption, label or arrow name`);
    ok(key.some((t) => /^O/.test(t)) || key.some((t) => /C/.test(t)), `${tag}: Key atoms labels name the reacting atoms`);
    ok(key.length < 10, `${tag}: Key atoms mode stays sparse (${key.length} labels)`);
    ok(await page.locator('#mechMount .ep .ep-elkey span').count() >= 2, `${tag}: element key beside the density key`);
    const legend = await page.evaluate(() => { const a = document.querySelector('#mechMount .ep .ep-arrowkey'); return { text: a.textContent, hidden: a.hidden, html: a.innerHTML }; });
    ok(!legend.hidden && /shifts/.test(legend.text) && /rgb\(255, 138, 31\)|#ff8a1f/i.test(legend.html), `${tag}: arrow legend shows the orange shift (${legend.text})`);
    const elkey = await page.evaluate(() => [...document.querySelectorAll('#mechMount .ep .ep-elkey span')].map((x) => x.textContent));
    ok(!elkey.includes('S') && elkey.includes('O'), `${tag}: the element key lists only elements visible in this frame (${elkey.join(' ')})`);
    // the C-H bond electrons forming C=C are a NEW BOND (gold), never a proton (cyan): no E1 frame may show it as cyan
    const cyanForm = await page.evaluate(() => { const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep; return ep.frames.flatMap((f) => f.arrows).filter((a) => /becomes C=C/.test(a.label) && a.meaning !== 'forms').length; });
    ok(cyanForm === 0, `${tag}: "C-H becomes C=C" arrows are all "forms" (${cyanForm} wrong)`);
    await setLab('all');
    const all = await labels();
    ok(all.length > key.length && all.includes('H'), `${tag}: All atoms shows a symbol on every atom (${all.length} labels)`);
    await setLab('off');
    ok((await labels()).length === 0, `${tag}: Labels off`);
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem('ml-ep-look'))).labels === 'off', `${tag}: the label choice is saved`);
    await setLab('key');
    // a fast double-click on ▶ goes two steps (with motion on, so there really is a glide to cut short)
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('#mechMount .ep .ep-strip .ep-chip').first().dispatchEvent('click');
    await page.waitForFunction(() => /step 1 of/.test(document.querySelector('#mechMount .ep .ep-count').textContent) && ![...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.st.anim, null, { timeout: 10000 });
    await page.evaluate(() => { const b = document.querySelector('#mechMount .ep .next'); b.click(); b.click(); });
    await page.waitForFunction(() => /step 3 of/.test(document.querySelector('#mechMount .ep .ep-count').textContent) && ![...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.st.anim, null, { timeout: 15000 });
    ok(true, `${tag}: a fast double-click on ▶ advances two steps`);
    // headless Chromium draws without a GPU, so a glide frame there takes ~0.3 s (about 30 ms in a real browser): 3 samples is enough to see the middle
    const q5 = await glideSamples(page, 6, 1800);
    ok(q5.length >= 3 && Math.min(...q5) > 0.02, `${tag}: Q5 glide never goes blank (${q5.length} samples, lowest ${Math.min(...q5).toFixed(3)})`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (tag === 'desktop'){
      // the label choice is remembered: close, open the 3D window again, and it is still "All atoms"
      await setLab('all');
      await page.click('#mechClose');
      await e1.locator('.rx-ep').click();
      await page.waitForSelector('#mechMount[data-ep-ready="1"] .ep .ep-strip .ep-chip', { timeout: 180000 });
      ok(await page.inputValue('#mechMount .ep .lab') === 'all', 'a new player starts with the label mode you chose');
      await setLab('key');
    }
    // close: the window goes, nothing is left running
    await page.click('#mechClose');
    ok(await page.locator('#mechWin').isHidden(), `${tag}: × closes the window`);
    if (tag === 'desktop'){
      // Cancel while building
      await e1.locator('.rx-ep').click();
      await page.waitForSelector('#mechMount .ep-cancel');
      await page.click('#mechMount .ep-cancel');
      ok(await page.locator('#mechWin').isHidden(), 'Cancel stops the build and closes the window');
      await page.waitForTimeout(500);
      ok(await page.locator('#mechMount .ep').count() === 0, 'a cancelled build never opens a player');
      // an addition card: the button is there but disabled
      await predict(page, 'CC1=CCCC1', 'HBr', false);
      const add = page.locator('#rxCards .rx-card .rx-ep').first();
      ok(await add.count() === 1 && await add.isDisabled(), 'addition card: ▶ 3D is disabled');
      ok(/later/.test(await add.getAttribute('title')), 'addition card: tooltip says it comes later');
      // hydroboration–oxidation has a 3D episode: 11 steps, valley at the organoborane, oxidation steps, the 1,2-shift as a second key moment
      await predict(page, 'CC1=CCCCC1', 'hydroboration', false);
      const hbBtn = page.locator('#rxCards .rx-card .rx-ep').first();
      ok(await hbBtn.count() === 1 && await hbBtn.isEnabled(), 'hydroboration card: ▶ 3D is enabled');
      await hbBtn.click();
      await page.waitForSelector('#mechMount[data-ep-ready="1"] .ep .ep-strip .ep-chip', { timeout: 180000 });
      ok(/step 1 of 11/.test(await page.textContent('#mechMount .ep .ep-count')), 'hydroboration 3D: 11 steps');
      // stepping never moves the layout: the window keeps one height through all 11 steps (it used to change by up to 160 px)
      const heights = await page.evaluate(async () => {
        const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep, out = [];
        for (let i = 0; i < ep.frames.length; i++){ ep.go(i); await new Promise((r) => setTimeout(r, 150)); out.push(Math.round(document.querySelector('#mechWin').getBoundingClientRect().height)); }
        ep.go(0); return out;
      });
      ok(Math.max(...heights) - Math.min(...heights) <= 2, `hydroboration 3D: the window height does not change from step to step (${Math.min(...heights)}–${Math.max(...heights)} px)`);
      // once built, the window is on screen (it used to be left far below, so on a phone nothing seemed to happen)
      await page.waitForTimeout(500);
      const winTop = await page.evaluate(() => document.querySelector('#mechWin').getBoundingClientRect().top);
      ok(winTop > -50 && winTop < 300, `hydroboration 3D: the window is scrolled into view when the player is ready (top ${Math.round(winTop)} px)`);
      const hbSum = await page.textContent('#mechMount .ep .ep-sum');
      ok(/1-methylcyclohexene/.test(hbSum) && /BH/.test(hbSum) && /2-methylcyclohexan-1-ol/.test(hbSum), `hydroboration 3D: step 1 summary names substrate, BH₃ and product (${hbSum})`);
      const hbWords = await allWords(page);
      ok(hbWords.some((t) => /organoborane/i.test(t)) && hbWords.some((t) => /carbon moving from B to O/.test(t)), 'hydroboration 3D: the organoborane intermediate and the 1,2-shift are on screen in words');
      ok(plainWords(hbWords).length === 0, 'hydroboration 3D: no Cα, β, Nu or LG');
      const hbInfo = await page.evaluate(() => { const ep = [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep; return { n: ep.frames.length, ts: ep.frames.filter((f) => f.ts).length, boron: ep.frames.map((f) => f.atoms[ep.episode ? ep.episode.roles.boron : 22].vis).filter(Boolean).length }; });
      ok(hbInfo.n === 11 && hbInfo.ts === 2, `hydroboration 3D: two transition states in the player (${JSON.stringify(hbInfo)})`);
      await page.evaluate(() => [...document.querySelectorAll('#mechMount *')].find((e) => e.__ep).__ep.go(7));
      await page.waitForFunction(() => /step 8 of 11/.test(document.querySelector('#mechMount .ep .ep-count').textContent), null, { timeout: 10000 });
      ok(/shift|moves from B to O|carbon/i.test(await page.textContent('#mechMount .ep .ep-cap')), 'hydroboration 3D: step 8 is the 1,2-shift');
      ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'hydroboration 3D: no sideways scroll');
      await page.click('#mechClose');
      // SN2: 2-bromobutane + NaCN in DMSO. Plain words, a one-line summary on step 1, and no blank picture mid-glide
      await page.fill('#nameInput', 'CC(Br)CC');
      await page.click('#nameBtn');
      await page.waitForFunction(() => /halide|Br/.test(document.querySelector('#rxFactList').textContent), null, { timeout: 10000 });
      await page.fill('#rxReagentInput', 'NaCN');
      await page.press('#rxReagentInput', 'Enter');
      await page.click('#rxSolvents .chip:has-text("DMSO")');
      await page.click('#rxPredict');
      await page.waitForSelector('#rxCards .rx-card');
      const sn2 = page.locator('#rxCards .rx-card', { has: page.locator('.rx-cardh b', { hasText: /^SN2$/ }) }).first();
      await sn2.locator('.rx-ep').click();
      await page.waitForSelector('#mechMount[data-ep-ready="1"] .ep .ep-strip .ep-chip', { timeout: 180000 });
      const sum = await page.textContent('#mechMount .ep .ep-sum');
      ok(/2-bromobutane/.test(sum) && /CN\u207b/.test(sum) && /2-methylbutanenitrile/.test(sum), `SN2 step 1 summary names substrate, CN⁻ and product (${sum})`);
      const sw = await allWords(page);
      ok(plainWords(sw).length === 0, 'SN2: no Cα, β, Nu or LG anywhere');
      ok(sw.some((t) => /incoming CN/.test(t)) && sw.some((t) => /leaving Br/.test(t)), 'SN2: labels say "incoming CN⁻" and "leaving Br⁻"');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const g = await glideSamples(page, 2, 2200);
      ok(g.length >= 3 && Math.min(...g) > 0.02, `SN2: the picture never goes blank mid-glide (${g.length} samples, lowest ${Math.min(...g).toFixed(3)})`);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.click('#mechClose');
      // and it survives a reload (a broken saved value is ignored, not fatal)
      await page.reload();
      await page.waitForSelector('#boot', { state: 'detached', timeout: 20000 });
      ok(JSON.parse(await page.evaluate(() => localStorage.getItem('ml-ep-look'))).labels === 'key', 'the saved look is still there after a reload');
    }
  } catch (e){
    ok(false, `${tag}: ${e.message.split('\n').slice(0, 5).join(' | ')}`);
  }
  ok(errors.length === 0, `${tag}: no page errors${errors.length ? ' - ' + errors[0].slice(0, 160) : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails} of ${checks} episode-ui checks FAILED` : `\nepisode-ui: all ${checks} checks passed`);
process.exit(fails ? 1 : 0);
