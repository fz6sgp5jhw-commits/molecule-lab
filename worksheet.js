// Guided Ch 7 worksheet (the Worksheet app tab). Content is data (data/ch7-worksheet.json); each step has a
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
      if (s.do){
        const need = KINDS[s.do.kind];
        if (!need) errs.push({ id, msg: `unknown action ${s.do.kind}` });
        else for (const k of [...need, 'label']) if (s.do[k] == null) errs.push({ id, msg: `${s.do.kind} action needs ${k}` });
      }
    }
  }
  return errs;
}

// ---------- UI ----------
// hooks: { setApp(tab), loadMol(smiles), runRx({smiles, steps, watch}), rank(smiles[], mode), plan(a, b), view(id), study({card, term}) }
export async function mountWorksheet(hooks){
  const $ = (id) => document.getElementById(id);
  const ws = await fetch('./data/ch7-worksheet.json').then((r) => r.json());
  const groups = groupsOf(ws);
  const store = { get(){ try { return JSON.parse(localStorage.getItem('ml-ws') || 'null'); } catch { return null; } },
    set(v){ try { localStorage.setItem('ml-ws', JSON.stringify(v)); } catch {} } };
  const saved = store.get() || {};
  const st = { p: ws.problems.find((p) => p.id === saved.p) || ws.problems[0], i: 0, shown: new Set(saved.shown || []) };
  st.i = Math.min(saved.p === st.p.id ? saved.i || 0 : 0, st.p.steps.length - 1);
  $('wsIntro').textContent = ws.intro;
  $('wsRoutine').textContent = ws.routine;

  const key = () => `${st.p.id}.${st.i}`;
  const save = () => store.set({ p: st.p.id, i: st.i, shown: [...st.shown] });

  function renderPicker(){
    const g = groups.find((x) => x.id === st.p.group);
    $('wsGroups').innerHTML = groups.map((x) => `<button type="button" class="chip" data-g="${esc(x.id)}" aria-pressed="${x === g}">${esc(x.id)}</button>`).join('');
    $('wsParts').hidden = g.problems.length < 2;
    $('wsParts').innerHTML = g.problems.length < 2 ? '' : g.problems.map((p) => `<button type="button" class="chip" data-p="${esc(p.id)}" aria-pressed="${p === st.p}">${esc(p.id.replace(g.id, '') || p.id)}</button>`).join('');
    for (const b of $('wsGroups').children) b.onclick = () => go(groups.find((x) => x.id === b.dataset.g).problems[0], 0);
    for (const b of $('wsParts').children) b.onclick = () => go(ws.problems.find((p) => p.id === b.dataset.p), 0);
  }
  function go(p, i){ st.p = p; st.i = i; save(); render(); }

  const studyChips = (s) => [
    ...(s.study || []).map((c) => `<button type="button" class="chip ws-study" data-card="${esc(c)}">📖 ${esc(c === 'stab' ? 'Alkene stability' : c === 'geom' ? 'E2 geometry' : c === 'lg' ? 'Leaving groups' : c)} card</button>`),
    ...(s.terms || []).map((t) => `<button type="button" class="chip ws-term" data-term="${esc(t)}">📖 ${esc(t)}</button>`),
  ].join('');

  function render(){
    renderPicker();
    const p = st.p, s = p.steps[st.i], open = st.shown.has(key()) || !s.ask;
    $('wsTitle').textContent = p.title;
    $('wsTask').textContent = p.task;
    $('wsKey').textContent = p.key;
    $('wsKeyBox').open = false;
    $('wsDots').innerHTML = p.steps.map((x, k) => `<button type="button" class="ws-dot" data-k="${k}" aria-current="${k === st.i}" aria-label="Step ${k + 1}: ${esc(x.t)}">${k + 1}</button>`).join('');
    for (const b of $('wsDots').children) b.onclick = () => go(p, +b.dataset.k);
    $('wsStepN').textContent = `Step ${st.i + 1} of ${p.steps.length}`;
    $('wsStepT').textContent = s.t;
    $('wsAsk').hidden = !s.ask;
    $('wsAskText').textContent = s.ask || '';
    $('wsShow').hidden = open;
    $('wsSay').hidden = !open;
    $('wsSay').innerHTML = `<ul>${s.say.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const d = s.do;
    $('wsDo').hidden = !open || !d;
    $('wsDo').textContent = d ? '▶ ' + d.label : '';
    $('wsStudy').innerHTML = studyChips(s);
    for (const b of $('wsStudy').querySelectorAll('.ws-study')) b.onclick = () => hooks.study({ card: b.dataset.card });
    for (const b of $('wsStudy').querySelectorAll('.ws-term')) b.onclick = () => hooks.study({ term: b.dataset.term });
    $('wsPrev').disabled = st.i === 0 && ws.problems.indexOf(p) === 0;
    const last = st.i === p.steps.length - 1, np = ws.problems[ws.problems.indexOf(p) + 1];
    $('wsNext').disabled = last && !np;
    $('wsNext').textContent = last ? (np ? `Next: ${np.id} →` : 'Done') : 'Next →';
    $('wsStatus').textContent = '';
    $('wsBackLabel').textContent = `${p.id} · step ${st.i + 1}`;
  }
  $('wsShow').onclick = () => { st.shown.add(key()); save(); render(); };
  $('wsPrev').onclick = () => {
    if (st.i > 0) return go(st.p, st.i - 1);
    const pp = ws.problems[ws.problems.indexOf(st.p) - 1]; if (pp) go(pp, pp.steps.length - 1);
  };
  $('wsNext').onclick = () => {
    if (st.i < st.p.steps.length - 1) return go(st.p, st.i + 1);
    const np = ws.problems[ws.problems.indexOf(st.p) + 1]; if (np) go(np, 0);
  };
  $('wsDo').onclick = async () => {
    const d = st.p.steps[st.i].do; if (!d) return;
    const status = $('wsStatus');
    status.textContent = '';
    try {
      if (d.kind === 'rx'){ hooks.runRx(d); status.textContent = d.watch ? `Ran Predict; the ${d.watch} mechanism is open in the Lab. Step through it with ▶.` : 'Ran Predict: the result cards are in the Lab.'; }
      else if (d.kind === 'newman' || d.kind === 'chair'){ hooks.loadMol(d.smiles); hooks.view(d.kind === 'newman' ? 'vnewman' : 'vchair'); status.textContent = d.kind === 'newman' ? 'Loaded in the Newman view: turn the back carbon with 60° ⟳.' : 'Loaded in the Chair view: press ⟲ Ring flip to see the other chair.'; }
      else if (d.kind === 'rank'){ status.textContent = 'Ranking…'; await hooks.rank(d.smiles, d.mode); status.textContent = 'Ranked: see the list in the Lab.'; }
      else if (d.kind === 'plan'){ status.textContent = 'Trying routes (rings take a few seconds)…'; await hooks.plan(d.a, d.b); status.textContent = 'Done: the routes are listed in the Lab.'; }
      else if (d.kind === 'mol'){ hooks.loadMol(d.smiles); hooks.setApp('mol'); return; }
    } catch (e){ console.error(e); status.textContent = 'That didn’t run: ' + e.message; }
    if (matchMedia('(max-width: 900px)').matches) hooks.scrollToLab(d.kind);
  };
  $('wsBack').onclick = () => { hooks.setApp('ws'); document.querySelector('#wsWin .ws-step').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  // the "↑ Q4a · step 2" button: shown when the step box is scrolled away (phone) or on another tab
  if ('IntersectionObserver' in window){
    new IntersectionObserver(([e]) => document.body.classList.toggle('ws-away', !e.isIntersecting)).observe(document.querySelector('#wsWin .ws-step'));
  }
  render();
  return { go: (id, i = 0) => go(ws.problems.find((p) => p.id === id), i), state: st };
}
