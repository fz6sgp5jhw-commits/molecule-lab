// Ch 7 guided worksheet tab (Playwright, desktop): picker and steps, Show me, and each kind of button driving the
// Lab — Predict + the mechanism viewer (Q6), Newman (Q3), ranking (Q8), a Study sheet chip, and a jump to the
// Molecule tab with the "↑ Worksheet" button back. The answers themselves are checked in worksheet.test.mjs.
import { chromium } from 'playwright';
const fails = []; const ok = (c, l) => { if (!c) fails.push(l); };
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/pubchem|opsin/, (r) => r.abort());
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto((process.env.BASE_URL || 'http://localhost:8765/') + '#worksheet'); await p.waitForSelector('#boot', { state: 'detached' });
await p.waitForFunction(() => document.querySelectorAll('#wsGroups .chip').length === 13, null, { timeout: 15000 }).catch(() => ok(false, 'picker: no 13 question chips'));
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'ws' && getComputedStyle(document.querySelector('#editor').closest('section')).display === 'none'), 'tab: #worksheet should open the Worksheet tab with the Draw window hidden');

const pick = async (g, part, k) => {
  await p.click(`#wsGroups [data-g="${g}"]`);
  if (part) await p.click(`#wsParts [data-p="${part}"]`);
  await p.click(`#wsDots [data-k="${k}"]`);
};
// Q6 step 4: think first, Show me, then Predict + E1 mechanism in the Lab
await pick('Q6', null, 3);
ok(await p.isVisible('#wsAsk') && await p.isVisible('#wsShow') && !(await p.isVisible('#wsDo')), 'Q6.4: the explanation should wait for Show me');
await p.click('#wsShow');
ok(/three humps/i.test(await p.textContent('#wsSay')), 'Q6.4: explanation text');
await p.click('#wsDo');
await p.waitForFunction(() => !document.querySelector('#mechWin').hidden && /E1/.test(document.querySelector('#mechTitle').textContent), null, { timeout: 30000 }).catch(() => ok(false, 'Q6.4: E1 mechanism did not open'));
ok(await p.evaluate(() => /major/.test(document.querySelector('#rxLamps .lamp[data-pw="E1"]')?.className || '')), 'Q6.4: E1 lamp should be major');
ok(await p.isVisible('#wsWin .ws-step'), 'Q6.4: the guide should stay on screen beside the Lab (sticky)');

// Q3 step 2: Newman view of 2-bromobutane
await pick('Q3', null, 1); await p.click('#wsShow'); await p.click('#wsDo');
await p.waitForFunction(() => document.querySelector('#vnewman').classList.contains('active') && /Br/.test(document.querySelector('#newmanBox').textContent), null, { timeout: 20000 }).catch(() => ok(false, 'Q3.2: Newman view not shown with Br'));

// Q8 step 2: rank the pair; the trisubstituted alkene (index 1) comes first
await pick('Q8', null, 1); await p.click('#wsShow'); await p.click('#wsDo');
await p.waitForFunction(() => document.querySelectorAll('#rxRankList li:not(.rx-rankhead)').length === 2, null, { timeout: 10000 }).catch(() => ok(false, 'Q8.2: no ranking list'));
ok(/^1/.test((await p.textContent('#rxRankList li:not(.rx-rankhead) .rx-place')).trim()), 'Q8.2: ranking places');

// a Study sheet chip opens the sheet at that card
await pick('Q4', 'Q4a', 0);
await p.click('#wsStudy .ws-study[data-card="E1"]');
ok(await p.evaluate(() => document.querySelector('#studyWin').open && document.querySelector('.st-card.st-hit')?.dataset.card === 'E1'), 'study chip: sheet should open at the E1 card');
await p.click('#studyClose');

// Prev/Next walk across problems, and the place is remembered
await pick('Q4', 'Q4a', 2); await p.click('#wsNext');
ok((await p.textContent('#wsTitle')).startsWith('Q4b') && (await p.textContent('#wsStepN')) === 'Step 1 of 4', 'next: last step of Q4a → Q4b step 1');

// Q2 step 3: load in the Molecule tab, then back with the floating button
await pick('Q2', null, 2); await p.click('#wsShow'); await p.click('#wsDo');
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'mol'), 'Q2.3: should switch to the Molecule tab');
ok(await p.isVisible('#wsBack') && /Q2 · step 3/.test(await p.textContent('#wsBack')), 'Q2.3: ↑ Worksheet button');
await p.click('#wsBack');
ok(await p.evaluate(() => document.querySelector('main').dataset.app === 'ws'), 'back: should return to the Worksheet tab');
await p.reload(); await p.waitForSelector('#boot', { state: 'detached' });
await p.waitForFunction(() => document.querySelector('#wsTitle').textContent.length > 0, null, { timeout: 15000 });
ok(/Naming/.test(await p.textContent('#wsTitle')) && (await p.textContent('#wsStepN')) === 'Step 3 of 4', 'reload: should come back to Q2 step 3');
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/worksheet-desk.png` });

ok(errs.length === 0, `page errors ${JSON.stringify(errs)}`);
await b.close();
if (fails.length){ console.log(fails.join('\n')); process.exit(1); }
console.log('worksheet-ui: all checks passed');
