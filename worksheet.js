// Study mode for the Ch 7 worksheet (the Worksheet app tab): triage first, then the guided walkthrough. Content is data (data/ch7-worksheet.json); each step has a
// think-first question, an explanation shown on "Show me", Study sheet links, and at most one action that
// runs the real app tools in the Lab beside the guide: Predict (+ the mechanism viewer), Newman, Chair,
// ranking and the planner. Every action's expected answer is checked against the engine in
// tests/worksheet.test.mjs, so the guide and the app can't disagree. The pure helpers are exported for that test.
import { findReagent, parseStep } from './reagents.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// [{reagent: 'NaOEt', solvent, heat}] → steps for predict/runSequence, with the reagent's usual solvent filled in
// (the same default the Reactions tab applies when a reagent is picked)
export function toSteps(cat, steps){
  return steps.map((s) => {
    let r = findReagent(cat, s.reagent), extra = {};
    if (!r){ const p = parseStep(cat, s.reagent); if (!p.error){ r = p.reagent; extra = { light: p.light, peroxide: p.peroxide }; } }
    return { reagent: r || null, solvent: s.solvent || (r && r.solvent) || null, heat: !!s.heat, ...extra };
  });
}

// the picker: one chip per question; a question with parts (Q4a–c, Q9a–n…) gets part chips
export function groupsOf(ws){
  const out = [];
  for (const p of ws.problems){
    let g = out.find((x) => x.id === p.group);
    if (!g){ g = { id: p.group, problems: [] }; out.push(g); }
    g.problems.push(p);
  }
  return out;
}

const KINDS = { rx: ['smiles', 'steps', 'expect'], newman: ['smiles'], chair: ['smiles'], mol: ['smiles'], rank: ['mode', 'smiles', 'expect'], plan: ['a', 'b', 'expect'] };
// structural checks (unique ids, known Study cards and glossary terms, well-formed actions) → [{id, msg}]
export function validate(ws, cards, terms){
  const errs = [], seen = new Set();
  for (const p of ws.problems){
    if (seen.has(p.id)) errs.push({ id: p.id, msg: 'duplicate id' });
    seen.add(p.id);
    if (!p.title || !p.task || !p.key || !p.steps || !p.steps.length) errs.push({ id: p.id, msg: 'needs title, task, key and steps' });
    for (const [i, s] of (p.steps || []).entries()){
      const id = `${p.id}.${i + 1}`;
      if (!s.t || !s.say || !s.say.length) errs.push({ id, msg: 'needs t and say' });
      for (const c of s.study || []) if (!cards.has(c)) errs.push({ id, msg: `unknown Study card ${c}` });
      for (const t of s.terms || []) if (!terms.has(t)) errs.push({ id, msg: `unknown glossary term ${t}` });
      if (s.check){
        const o = s.check.options || [];
        if (!s.check.q || o.length < 2 || o.filter((x) => x.right).length !== 1 || o.some((x) => !x.t || !x.why)) errs.push({ id, msg: 'check needs q and 2+ options (t, why), exactly one right' });
      }
      if (s.do){
        const need = KINDS[s.do.kind];
        if (!need) errs.push({ id, msg: `unknown action ${s.do.kind}` });
        else for (const k of [...need, 'label']) if (s.do[k] == null) errs.push({ id, msg: `${s.do.kind} action needs ${k}` });
      }
    }
  }
  if (!Array.isArray(ws.checklist) || !ws.checklist.length || ws.checklist.some((c) => !c.t || !c.hint)) errs.push({ id: 'checklist', msg: 'needs steps with t and hint' });
  return errs;
}

// ---------- UI ----------
// Study mode: one screen, no step pages. Left: the problem (drawn), a Triage checklist (answer each step in a few
// words, mark ✓ ~ ✗) and the Walkthrough (every step listed at once). Middle: the mechanism and result cards.
// Right: the viewer and the "Where I break" tally (which checklist steps get ~ or ✗ most, across problems).
// hooks: { setApp(tab), loadMol(smiles), fresh(smiles), pic(smiles), runRx({smiles, steps, watch}), rank(smiles[], mode),
//          plan(a, b), view(id), study({card, term}), scrollToLab(kind) }
export const MARKS = { ok: '✓', meh: '~', no: '✗' };

// the problem's structure: p.pic (string, or null for none), else the first action's molecule(s)
export function picOf(p){
  if ('pic' in p) return p.pic;
  for (const s of p.steps){
    const d = s.do || {};
    if (d.kind === 'plan') return `${d.a}>>${d.b}`;
    if (Array.isArray(d.smiles)) return d.smiles.join('.');
    if (d.smiles) return d.smiles;
  }
  return null;
}

// tally: for each checklist step, the problems marked ~ or ✗ there → [{k, t, no: [ids], meh: [ids]}], plus counts
export function tally(ws, triage){
  const rows = ws.checklist.map((c, k) => ({ k, t: c.t, no: [], meh: [] }));
  let done = 0;
  for (const p of ws.problems){
    const tr = triage[p.id];
    if (!tr || !(tr.marks || []).some(Boolean)) continue;
    done++;
    (tr.marks || []).forEach((m, k) => { if (rows[k] && (m === 'no' || m === 'meh')) rows[k][m].push(p.id); });
  }
  return { rows, done, total: ws.problems.length };
}

// The diagnostic (triage checklist, ✓ ~ ✗ marks, Where I break tally) is switched off for now (the owner, 2026-11-27):
// the tab is a read-through with concept checks. Its code and the checklists in the data stay, to turn back on later.
export const DIAGNOSTIC = false;

// the worksheets Study mode can show; each keeps its own place, mode and triage
export const SHEETS = [
  { id: 'ch7', label: 'Ch 7', file: './data/ch7-worksheet.json' },
  { id: 'ch8', label: 'Ch 8/10', file: './data/ch8-10-worksheet.json' },
];

export async function mountWorksheet(hooks){
  const $ = (id) => document.getElementById(id);
  const all = Object.fromEntries(await Promise.all(SHEETS.map(async (x) => [x.id, await fetch(x.file).then((r) => r.json())])));
  const store = { get(){ try { return JSON.parse(localStorage.getItem('ml-ws') || 'null'); } catch { return null; } },
    set(v){ try { localStorage.setItem('ml-ws', JSON.stringify(v)); } catch {} } };
  let saved = store.get() || {};
  if (saved.p && !saved.sheets) saved = { sheet: 'ch7', sheets: { ch7: saved } }; // before Ch 8/10: one sheet
  const states = {};
  for (const x of SHEETS){
    const w = all[x.id], sv = (saved.sheets || {})[x.id] || {};
    states[x.id] = { p: w.problems.find((p) => p.id === sv.p) || w.problems[0], shown: new Set(sv.shown || []),
      triage: sv.triage || {}, mode: sv.mode === 'walk' ? 'walk' : 'triage', primed: !!sv.primed };
  }
  let sheet = all[saved.sheet] ? saved.sheet : 'ch7', ws, groups, st;
  const save = () => store.set({ sheet, sheets: Object.fromEntries(Object.entries(states).map(([k, v]) =>
    [k, { p: v.p.id, shown: [...v.shown], triage: v.triage, mode: v.mode, primed: v.primed }])) });
  const tri = (id = st.p.id) => (st.triage[id] ||= { notes: [], marks: [] });
  function useSheet(id){
    sheet = id; ws = all[id]; groups = groupsOf(ws); st = states[id];
    $('wsIntro').textContent = ws.intro;
    $('wsRoutine').textContent = ws.routine;
    $('wsTriIntro').textContent = ws.triageIntro || '';
    $('wsSheetTitle').textContent = ws.title || 'Study';
    // the warm-up reading: open until it has been read once on this sheet
    const pr = ws.primer;
    $('wsPrimer').hidden = !pr;
    if (pr){
      $('wsPrimerT').textContent = pr.title;
      $('wsPrimerBody').innerHTML = pr.paras.map((x) => `<p>${esc(x)}</p>`).join('');
      $('wsPrimer').open = !st.primed;
    }
    $('wsSheets').innerHTML = SHEETS.map((x) => `<button type="button" class="chip" data-s="${x.id}" aria-pressed="${x.id === id}">${esc(x.label)}</button>`).join('');
    for (const b of $('wsSheets').children) b.onclick = () => { if (b.dataset.s !== sheet){ useSheet(b.dataset.s); save(); render(); loadProblem(); } };
  }
  document.querySelector('main').classList.toggle('ws-diag', DIAGNOSTIC);
  for (const id of ['wsModes', 'wsTriIntro', 'wsTriage', 'wsTallyWin']) $(id).hidden = !DIAGNOSTIC;
  $('wsPrimer').addEventListener('toggle', () => { if (!$('wsPrimer').open && !st.primed){ st.primed = true; save(); } });
  $('wsPrimerDone').onclick = () => { $('wsPrimer').open = false; };
  useSheet(sheet);

  function renderPicker(){
    const g = groups.find((x) => x.id === st.p.group);
    const flag = (ps) => ps.some((p) => (st.triage[p.id]?.marks || []).some(Boolean)) ? ' ws-done' : '';
    $('wsGroups').innerHTML = groups.map((x) => `<button type="button" class="chip${flag(x.problems)}" data-g="${esc(x.id)}" aria-pressed="${x === g}">${esc(x.id)}</button>`).join('');
    $('wsParts').hidden = g.problems.length < 2;
    $('wsParts').innerHTML = g.problems.length < 2 ? '' : g.problems.map((p) => `<button type="button" class="chip${flag([p])}" data-p="${esc(p.id)}" aria-pressed="${p === st.p}">${esc(p.id.replace(g.id, '') || p.id)}</button>`).join('');
    for (const b of $('wsGroups').children) b.onclick = () => go(groups.find((x) => x.id === b.dataset.g).problems[0]);
    for (const b of $('wsParts').children) b.onclick = () => go(ws.problems.find((p) => p.id === b.dataset.p));
  }
  function go(p){
    const changed = p !== st.p;
    st.p = p; save(); render();
    if (changed) loadProblem();
  }
  // a new problem replaces whatever the Lab was showing (no stale chair or mechanism from the last one)
  function loadProblem(){
    const s = picOf(st.p);
    hooks.fresh(s ? s.split('>>')[0] : null);
  }

  const studyChips = (s) => [
    ...(s.study || []).map((c) => `<button type="button" class="chip ws-study" data-card="${esc(c)}">📖 ${esc(c === 'stab' ? 'Alkene stability' : c === 'geom' ? 'E2 geometry' : c === 'lg' ? 'Leaving groups' : c)} card</button>`),
    ...(s.terms || []).map((t) => `<button type="button" class="chip ws-term" data-term="${esc(t)}">📖 ${esc(t)}</button>`),
  ].join('');

  function renderPic(){
    const s = picOf(st.p);
    let html = '';
    if (s){
      const [a, b] = s.split('>>');
      const one = (x) => { try { return hooks.pic(x); } catch { return ''; } };
      html = b ? `${one(a)}<span class="ws-arrow">→</span>${one(b)}` : one(a);
    }
    $('wsPic').innerHTML = html;
    $('wsPic').hidden = !html;
  }

  function renderTriage(){
    const t = tri(), on = st.mode === 'triage';
    $('wsTriage').innerHTML = ws.checklist.map((c, k) => {
      const m = t.marks[k] || '';
      return `<div class="ws-tri" data-k="${k}" data-m="${m}">
        <label for="wsTri${k}"><b>${k + 1}</b> ${esc(c.t)}</label>
        <input id="wsTri${k}" autocomplete="off" placeholder="${esc(c.hint)}" value="${esc(t.notes[k] || '')}" ${on ? '' : 'readonly'}>
        <span class="ws-marks">${Object.entries(MARKS).map(([v, ch]) => `<button type="button" class="ws-mark" data-v="${v}" aria-pressed="${m === v}" aria-label="${esc(c.t)}: ${v === 'ok' ? 'sure' : v === 'meh' ? 'guessing' : 'stuck'}">${ch}</button>`).join('')}</span>
      </div>`;
    }).join('');
    for (const row of $('wsTriage').children){
      const k = +row.dataset.k;
      row.querySelector('input').oninput = (e) => { tri().notes[k] = e.target.value; save(); };
      for (const b of row.querySelectorAll('.ws-mark')) b.onclick = () => {
        const t = tri(); t.marks[k] = t.marks[k] === b.dataset.v ? '' : b.dataset.v;
        save(); renderTriage(); renderTally(); renderPicker();
      };
    }
  }

  // the read-through: every step's explanation is open (no Show), then its concept check. Picking an option shows
  // why that option is right or wrong; a wrong pick can be followed by another. In diagnostic mode (off for now) the
  // old think-first gate comes back: the explanation waits for Show.
  function renderWalk(){
    const p = st.p;
    $('wsKey').textContent = p.key;
    $('wsWalk').innerHTML = p.steps.map((s, i) => {
      const open = !DIAGNOSTIC || st.shown.has(`${p.id}.${i}`) || !s.ask;
      const c = s.check;
      return `<li class="ws-step" data-i="${i}">
        <h4>${i + 1} · ${esc(s.t)}</h4>
        ${DIAGNOSTIC && s.ask ? `<div class="ws-ask"><b>🤔</b> ${esc(s.ask)}</div>` : ''}
        ${open ? `<ul class="ws-say">${s.say.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<button type="button" class="ws-show">Show</button>'}
        ${open && s.do ? `<button type="button" class="primary ws-do">▶ ${esc(s.do.label)}</button>` : ''}
        <div class="note ws-status" role="status"></div>
        ${open && c ? `<div class="ws-check"><p class="ws-q"><b>Check:</b> ${esc(c.q)}</p>
          <div class="ws-opts">${c.options.map((o, k) => `<button type="button" class="ws-opt" data-k="${k}">${esc(o.t)}</button>`).join('')}</div>
          <p class="ws-why" role="status" hidden></p></div>` : ''}
        <div class="chips">${studyChips(s)}</div>
      </li>`;
    }).join('');
    for (const li of $('wsWalk').children){
      const i = +li.dataset.i, s = p.steps[i];
      li.querySelector('.ws-show')?.addEventListener('click', () => { st.shown.add(`${p.id}.${i}`); save(); renderWalk(); });
      li.querySelector('.ws-do')?.addEventListener('click', () => runDo(s.do, li.querySelector('.ws-status')));
      for (const b of li.querySelectorAll('.ws-opt')) b.onclick = () => {
        const o = s.check.options[+b.dataset.k], why = li.querySelector('.ws-why');
        b.dataset.state = o.right ? 'right' : 'wrong';
        why.hidden = false;
        why.className = 'ws-why ' + (o.right ? 'ok' : 'bad');
        why.textContent = (o.right ? '✓ Right. ' : '✗ Not quite. ') + o.why + (o.right ? '' : ' Try another.');
        if (o.right) for (const x of li.querySelectorAll('.ws-opt')) x.disabled = true;
      };
      for (const b of li.querySelectorAll('.ws-study')) b.onclick = () => hooks.study({ card: b.dataset.card });
      for (const b of li.querySelectorAll('.ws-term')) b.onclick = () => hooks.study({ term: b.dataset.term });
    }
  }

  function renderTally(){
    const { rows, done, total } = tally(ws, st.triage);
    const max = Math.max(1, ...rows.map((r) => r.no.length + r.meh.length));
    const next = ws.problems.slice(ws.problems.indexOf(st.p) + 1).concat(ws.problems)
      .find((p) => !(st.triage[p.id]?.marks || []).some(Boolean) && p !== st.p);
    $('wsTallyHead').textContent = `Triaged ${done} of ${total}`;
    $('wsNextUn').hidden = !next;
    $('wsNextUn').dataset.p = next ? next.id : '';
    $('wsNextUn').textContent = next ? `Next untriaged: ${next.id} →` : '';
    $('wsTally').innerHTML = rows.map((r) => {
      const n = r.no.length + r.meh.length;
      return `<li class="ws-trow">
        <div class="ws-tlabel"><b>${r.k + 1}</b> ${esc(r.t)} <span class="ws-tn">${n ? `${r.no.length}✗ ${r.meh.length}~` : '–'}</span></div>
        <div class="ws-bar" aria-hidden="true"><i class="no" style="width:${100 * r.no.length / max}%"></i><i class="meh" style="width:${100 * r.meh.length / max}%"></i></div>
        ${n ? `<div class="ws-tids">${[...r.no.map((id) => [id, 'no']), ...r.meh.map((id) => [id, 'meh'])].map(([id, m]) => `<button type="button" class="chip ws-tid ${m}" data-p="${esc(id)}">${esc(id)}</button>`).join('')}</div>` : ''}
      </li>`;
    }).join('');
    for (const b of $('wsTally').querySelectorAll('.ws-tid')) b.onclick = () => go(ws.problems.find((p) => p.id === b.dataset.p));
  }

  function render(){
    if (!DIAGNOSTIC) st.mode = 'walk';
    renderPicker();
    const p = st.p;
    $('wsTitle').textContent = p.title;
    $('wsTask').textContent = p.task;
    renderPic();
    for (const b of $('wsModes').children) b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode));
    $('wsWin').dataset.mode = st.mode;
    renderTriage(); renderWalk(); renderTally();
    const i = ws.problems.indexOf(p);
    $('wsPrev').disabled = i === 0;
    $('wsNext').disabled = i === ws.problems.length - 1;
    $('wsNext').textContent = i < ws.problems.length - 1 ? `Next: ${ws.problems[i + 1].id} →` : 'Done';
    $('wsBackLabel').textContent = p.id;
  }

  async function runDo(d, status){
    status.textContent = '';
    try {
      if (d.kind === 'rx'){ hooks.runRx(d); status.textContent = d.watch ? `The ${d.watch} mechanism is open in the Lab: step through it with ▶ or the arrow keys.` : 'Ran Predict: the result cards are in the Lab.'; }
      else if (d.kind === 'newman' || d.kind === 'chair'){ hooks.loadMol(d.smiles); hooks.view(d.kind === 'newman' ? 'vnewman' : 'vchair'); status.textContent = d.kind === 'newman' ? 'In the Newman view: turn the back carbon with 60° ⟳.' : 'In the Chair view: press ⟲ Ring flip to see the other chair.'; }
      else if (d.kind === 'rank'){ status.textContent = 'Ranking…'; await hooks.rank(d.smiles, d.mode); status.textContent = 'Ranked: see the list in the Lab.'; }
      else if (d.kind === 'plan'){ status.textContent = 'Trying routes (rings take a few seconds)…'; await hooks.plan(d.a, d.b); status.textContent = 'Done: the routes are listed in the Lab.'; }
      else if (d.kind === 'mol'){ hooks.loadMol(d.smiles); hooks.setApp('mol'); return; }
    } catch (e){ console.error(e); status.textContent = 'That didn’t run: ' + e.message; }
    if (matchMedia('(max-width: 1100px)').matches) hooks.scrollToLab(d.kind);
  }

  for (const b of $('wsModes').children) b.onclick = () => { st.mode = b.dataset.mode; save(); render(); };
  $('wsPrev').onclick = () => { const pp = ws.problems[ws.problems.indexOf(st.p) - 1]; if (pp) go(pp); };
  $('wsNext').onclick = () => { const np = ws.problems[ws.problems.indexOf(st.p) + 1]; if (np) go(np); };
  $('wsNextUn').onclick = () => { const np = ws.problems.find((p) => p.id === $('wsNextUn').dataset.p); if (np){ st.mode = 'triage'; go(np); } };
  $('wsReset').onclick = () => {
    if (!confirm('Clear every triage answer and mark? This can’t be undone.')) return;
    st.triage = {}; save(); render();
  };
  $('wsBack').onclick = () => { hooks.setApp('ws'); $('wsWin').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // the floating "↑ Worksheet Q4a" button: shown when the guide is scrolled away (phone) or on another tab
  if ('IntersectionObserver' in window){
    new IntersectionObserver(([e]) => document.body.classList.toggle('ws-away', !e.isIntersecting)).observe($('wsTitle'));
  }
  render();
  if (document.querySelector('main').dataset.app === 'ws') loadProblem();
  return { go: (id) => go(ws.problems.find((p) => p.id === id)), sheet: (id) => { useSheet(id); save(); render(); loadProblem(); }, get state(){ return st; } };
}
