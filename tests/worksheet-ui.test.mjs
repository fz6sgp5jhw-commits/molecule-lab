// Study mode (Ch 7 worksheet tab, Playwright): the one-screen layout at 1440 px (three columns, no page scroll),
// triage marks and the "Where I break" tally, the walkthrough driving the Lab — Predict + the mechanism viewer (Q6),
// Newman (Q3), ranking (Q8), a Study sheet chip, the Molecule tab and back — and a new problem clearing the Lab.
// The answers themselves are checked in worksheet.test.mjs.
import { chromium } from 'playwright';
const fails = []; const ok = (c, l) => { if (!c) fails.push(l); };
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/pubchem|opsin/, (r) => r.abort());
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto((process.env.BASE_URL || 'http://localhost:8765/') + '#worksheet'); await p.waitForSelector('#boot', { state: 'detached' });
await p.waitForFunction(() => document.querySelectorAll('#wsGroups .chip').length === 13, null, { timeout: 15000 }).catch(() => ok(false, 'picker: no 13 question chips'));
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'ws' && getComputedStyle(document.querySelector('#editor').closest('section')).display === 'none'), 'tab: #worksheet should open the Worksheet tab with the Draw window hidden');
ok(await p.evaluate(() => document.querySelector('#wsPrimer').open), 'ch7: warm-up reading open on the first visit');
await p.click('#wsPrimerDone');

const pick = async (g, part) => {
  await p.click(`#wsGroups [data-g="${g}"]`);
  if (part) await p.click(`#wsParts [data-p="${part}"]`);
};
const box = (sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, b: r.bottom }; }, sel);

// layout before anything runs: guide | viewer (big, in the middle) | tally, and the page itself doesn't scroll
await pick('Q7');
const [g, v, t] = [await box('#wsWin'), await box('#viewerWin'), await box('#wsTallyWin')];
ok(g.x + g.w <= v.x && v.x + v.w <= t.x && Math.abs(g.y - v.y) < 4 && Math.abs(t.y - v.y) < 4, `layout: guide | viewer | tally side by side ${JSON.stringify([g, v, t])}`);
ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 2), 'layout: the page should not scroll at 1440×900');
ok(await p.isVisible('#wsPic svg'), 'Q7: the structure is drawn');

// triage: seven rows; marks toggle, survive a reload and feed the tally
ok(await p.locator('#wsTriage .ws-tri').count() === 7, 'triage: seven checklist rows');
ok(!(await p.isVisible('#wsWalk')), 'triage mode: the walkthrough waits');
await p.fill('#wsTri2', 'weak, heat');
await p.click('#wsTriage .ws-tri[data-k="4"] .ws-mark[data-v="meh"]');
await p.click('#wsTriage .ws-tri[data-k="5"] .ws-mark[data-v="no"]');
await p.click('#wsTriage .ws-tri[data-k="0"] .ws-mark[data-v="ok"]');
ok(/Triaged 1 of/.test(await p.textContent('#wsTallyHead')), 'tally: one problem triaged');
ok(await p.isVisible('#wsTally .ws-trow:nth-child(6) .ws-tid.no[data-p="Q7"]'), 'tally: Q7 listed as ✗ under step 6');
ok(await p.isVisible('#wsTally .ws-trow:nth-child(5) .ws-tid.meh[data-p="Q7"]'), 'tally: Q7 listed as ~ under step 5');
await p.click('#wsTriage .ws-tri[data-k="0"] .ws-mark[data-v="ok"]');
ok(await p.getAttribute('#wsTriage .ws-tri[data-k="0"]', 'data-m') === '', 'triage: a second press clears the mark');
await p.click('#wsNextUn');
ok(!(await p.textContent('#wsTitle')).startsWith('1-(1-Bromo'), 'next untriaged: moves on from Q7');
await p.click('#wsTally .ws-tid[data-p="Q7"] >> nth=0');
ok((await p.inputValue('#wsTri2')) === 'weak, heat', 'tally chip: back to Q7 with its notes');

// walkthrough: every step listed; Q6 step 4 runs Predict and opens the E1 mechanism in the middle column
await pick('Q6'); await p.click('#wsModes [data-mode="walk"]');
ok(await p.locator('#wsWalk .ws-step').count() === 4, 'Q6: all four steps listed at once');
const s4 = '#wsWalk .ws-step[data-i="3"]';
ok(await p.isVisible(`${s4} .ws-show`) && !(await p.isVisible(`${s4} .ws-do`)), 'Q6.4: the explanation should wait for Show');
await p.click(`${s4} .ws-show`);
ok(/three humps/i.test(await p.textContent(`${s4} .ws-say`)), 'Q6.4: explanation text');
await p.click(`${s4} .ws-do`);
await p.waitForFunction(() => !document.querySelector('#mechWin').hidden && /E1/.test(document.querySelector('#mechTitle').textContent), null, { timeout: 30000 }).catch(() => ok(false, 'Q6.4: E1 mechanism did not open'));
ok(await p.evaluate(() => /major/.test(document.querySelector('#rxLamps .lamp[data-pw="E1"]')?.className || '')), 'Q6.4: E1 lamp should be major');
const [g2, m2, v2] = [await box('#wsWin'), await box('#mechWin'), await box('#viewerWin')];
ok(g2.x < m2.x && m2.x < v2.x && Math.abs(m2.y - g2.y) < 4, 'Q6.4: guide, mechanism and viewer side by side');
ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 2), 'Q6.4: still no page scroll');

// a new problem clears the Lab: no mechanism or result cards from Q6 left over
await pick('Q3');
ok(await p.evaluate(() => document.querySelector('#mechWin').hidden && !document.querySelector('main').classList.contains('ws-rx')), 'Q3: the Q6 mechanism and cards should be cleared');
await p.click('#wsWalk .ws-step[data-i="1"] .ws-show').catch(() => {}); await p.click('#wsWalk .ws-step[data-i="1"] .ws-do');
await p.waitForFunction(() => document.querySelector('#vnewman').classList.contains('active') && /Br/.test(document.querySelector('#newmanBox').textContent), null, { timeout: 20000 }).catch(() => ok(false, 'Q3.2: Newman view not shown with Br'));

// Q8 step 2: rank the pair; the trisubstituted alkene comes first
await pick('Q8'); await p.click('#wsWalk .ws-step[data-i="1"] .ws-show').catch(() => {}); await p.click('#wsWalk .ws-step[data-i="1"] .ws-do');
await p.waitForFunction(() => document.querySelectorAll('#rxRankList li:not(.rx-rankhead)').length === 2, null, { timeout: 10000 }).catch(() => ok(false, 'Q8.2: no ranking list'));
ok(/^1/.test((await p.textContent('#rxRankList li:not(.rx-rankhead) .rx-place')).trim()), 'Q8.2: ranking places');

// a Study sheet chip opens the sheet at that card
await pick('Q4', 'Q4a');
await p.click('#wsWalk .ws-study[data-card="E1"] >> nth=0');
ok(await p.evaluate(() => document.querySelector('#studyWin').open && document.querySelector('.st-card.st-hit')?.dataset.card === 'E1'), 'study chip: sheet should open at the E1 card');
await p.click('#studyClose');

// Next walks to the next problem
await p.click('#wsNext');
ok((await p.textContent('#wsTitle')).startsWith('Q4b'), 'next: Q4a → Q4b');

// Q2 step 3: load in the Molecule tab, then back with the floating button; the place is remembered
await pick('Q2'); await p.click('#wsWalk .ws-step[data-i="2"] .ws-show').catch(() => {}); await p.click('#wsWalk .ws-step[data-i="2"] .ws-do');
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'mol'), 'Q2.3: should switch to the Molecule tab');
ok(await p.isVisible('#wsBack') && /Q2/.test(await p.textContent('#wsBack')), 'Q2.3: ↑ Worksheet button');
await p.click('#wsBack');
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'ws'), 'back: should return to the Worksheet tab');
await p.reload(); await p.waitForSelector('#boot', { state: 'detached' });
await p.waitForFunction(() => document.querySelector('#wsTitle').textContent.length > 0, null, { timeout: 15000 });
ok(/Naming/.test(await p.textContent('#wsTitle')) && await p.isVisible('#wsWalk'), 'reload: should come back to Q2 in Walkthrough');
ok(/Triaged 1 of/.test(await p.textContent('#wsTallyHead')), 'reload: the triage is kept');
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/worksheet-desk.png` });

// Ch 8/10: its own warm-up reading (open the first time), its own checklist, an addition mechanism; Ch 7 keeps its place
await p.click('#wsSheets [data-s="ch8"]');
ok(await p.evaluate(() => document.querySelector('#wsPrimer').open) && /nucleophile/.test(await p.textContent('#wsPrimerBody')), 'ch8: warm-up reading open on the first visit');
await p.click('#wsPrimerDone');
ok(!(await p.evaluate(() => document.querySelector('#wsPrimer').open)), 'ch8: Got it closes the reading');
ok(await p.locator('#wsTriage .ws-tri').count() === 6 && /Intermediate/.test(await p.textContent('#wsTriage')), 'ch8: six addition checklist rows');
await pick('Q2', 'Q2h'); await p.click('#wsModes [data-mode="walk"]');
await p.click('#wsWalk .ws-step[data-i="1"] .ws-show'); await p.click('#wsWalk .ws-step[data-i="1"] .ws-do');
await p.waitForFunction(() => !document.querySelector('#mechWin').hidden, null, { timeout: 30000 }).catch(() => ok(false, 'ch8 Q2h: the bromonium mechanism did not open'));
await p.click('#wsSheets [data-s="ch7"]');
ok(/Naming/.test(await p.textContent('#wsTitle')) && !(await p.evaluate(() => document.querySelector('#wsPrimer').open)), 'ch7: back at Q2, reading stays closed once seen');

// phone width: stacked, no sideways scroll
await p.setViewportSize({ width: 390, height: 844 });
ok(await p.evaluate(() => document.documentElement.scrollWidth <= 391), 'phone: no sideways scroll at 390 px');

ok(errs.length === 0, `page errors ${JSON.stringify(errs)}`);
await b.close();
if (fails.length){ console.log(fails.join('\n')); process.exit(1); }
console.log('worksheet-ui: all checks passed');
