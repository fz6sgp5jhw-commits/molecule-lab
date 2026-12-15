// The 3D episode player: a translucent space-filling surface coloured by electron density (red = rich, blue = poor), a thin ball-and-stick model inside,
// curved arrows, a camera that turns to face the action, step / play, a frame strip, the caption and explanation, the energy hill and "Look settings".
//
//   import { mountEpisode } from './episode-player.js';
//   const player = await mountEpisode(hostElement, episodeJson, { steps: 'key' | '7-9' });   // steps: which frames to show (default all)
//   player.go(n); player.destroy();
//
// Needs the global $3Dmol (the repo's local 3Dmol-min.js loaded by the page). It adds its own styles once; the look can follow the page through the
// CSS variables --ep-line, --ep-card, --ep-ink, --ep-soft, --ep-accent, --ep-focus (defaults are a light card with a dark picture).
// The episode JSON is made by episode-core.js (buildEpisode).

const CSS = `

/* ---- the player ---- */
.ep{margin:18px 0;border:1px solid var(--ep-line,#dfe5eb);border-radius:14px;background:var(--ep-card,#fff);overflow:hidden}
.ep .ep-stage{position:relative;height:min(62vw,420px);min-height:300px;background:#0e151d}
.ep .ep-stage .ep-view{position:absolute;inset:0}
.ep .ep-badge{position:absolute;left:10px;top:8px;font:600 13px system-ui;color:#cfe0ee;background:#0e151dcc;border-radius:99px;padding:2px 10px;pointer-events:none}
.ep .ep-ts{position:absolute;right:10px;top:8px;font:700 12px system-ui;color:#ffd166;background:#0e151dcc;border-radius:99px;padding:2px 10px;pointer-events:none}
.ep .ep-key{position:absolute;color:#cfe0ee;font:12px system-ui;left:10px;bottom:8px;pointer-events:none;display:flex;gap:8px;align-items:center}
.ep .ep-key i{display:inline-block;width:90px;height:8px;border-radius:4px;background:linear-gradient(90deg,#e63228,#fabe37,#5fc878,#3cafe1,#285aeb)}
.ep .ep-elkey{position:absolute;left:10px;bottom:28px;display:flex;flex-wrap:wrap;gap:3px 10px;max-width:calc(100% - 20px);color:#cfe0ee;font:600 12px system-ui;pointer-events:none}
.ep .ep-elkey span{display:inline-flex;align-items:center;gap:4px}
.ep .ep-elkey i{display:inline-block;width:11px;height:11px;border-radius:50%;border:1px solid #ffffff55}
.ep .ep-sum{padding:8px 14px 0;font:600 14.5px/1.35 system-ui;color:var(--ep-ink,#12202e)}
.ep .ep-rolekey{display:flex;flex-wrap:wrap;gap:2px 14px;padding:6px 14px 0;font:12.5px system-ui;color:var(--ep-soft,#5b6b7b)}
.ep .ep-rolekey span{display:inline-flex;align-items:center;gap:5px}
.ep .ep-rolekey i{display:inline-block;width:11px;height:11px;border-radius:3px;border:2px solid}
.ep .ep-arrowkey{display:flex;flex-wrap:wrap;gap:4px 16px;margin:4px 0 2px;font:600 13.5px system-ui;color:var(--ep-ink,#12202e)}
.ep .ep-arrowkey span{display:inline-flex;align-items:center;gap:6px}
.ep .ep-arrowkey i{display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #0e151d88}
.ep .ep-look select{font:inherit;min-height:32px}
.ep .ep-ctl{display:flex;gap:8px;align-items:center;padding:10px 12px 4px;flex-wrap:wrap}
.ep button{font:600 15px system-ui;border:1px solid var(--ep-line,#dfe5eb);background:var(--ep-card,#fff);color:var(--ep-ink,#12202e);border-radius:10px;min-width:48px;min-height:44px;padding:0 14px;cursor:pointer}
.ep button.primary{background:var(--ep-ink,#12202e);color:var(--ep-bg,#f4f6f8)}
.ep button:focus-visible{outline:3px solid var(--ep-focus,#1f6fd1);outline-offset:2px}
.ep .ep-count{margin-left:auto;color:var(--ep-soft,#5b6b7b);font-size:14px}
.ep .ep-words{padding:4px 14px 10px}
.ep .ep-cap{font:800 clamp(19px,4.6vw,24px)/1.2 system-ui;letter-spacing:-.01em;margin:4px 0}
.ep .ep-say{font-size:14.5px;line-height:1.5;color:var(--ep-soft,#5b6b7b);margin:6px 0 0}
.ep .ep-hillrow{display:flex;gap:10px;align-items:center;padding:0 14px 6px;color:var(--ep-soft,#5b6b7b);font-size:12.5px}
.ep svg.hill{width:120px;height:50px;flex:none}
.ep svg.hill path{fill:none;stroke:var(--ep-soft,#5b6b7b);stroke-width:2}
.ep svg.hill circle{fill:var(--ep-accent,#d9480f)}
.ep .ep-strip{display:flex;gap:8px;overflow-x:auto;padding:6px 12px 12px;scroll-snap-type:x proximity}
.ep .ep-chip{flex:none;scroll-snap-align:start;width:92px;padding:0;border-radius:10px;border:2px solid var(--ep-line,#dfe5eb);background:#0e151d;color:#cfe0ee;overflow:hidden;text-align:left;min-height:0;display:block}
.ep .ep-chip img{display:block;width:100%;height:60px;object-fit:cover;background:#0e151d}
.ep .ep-chip span{display:block;padding:2px 6px 4px;font:600 11px/1.2 system-ui;height:44px;overflow:hidden}
.ep .ep-chip[aria-current=true]{border-color:var(--ep-focus,#1f6fd1);box-shadow:0 0 0 2px var(--ep-focus,#1f6fd1)}
.ep .ep-chip.ep-keyed{border-color:var(--ep-accent,#d9480f);position:static}
.ep .ep-chip.ep-keyed[aria-current=true]{box-shadow:0 0 0 2px var(--ep-accent,#d9480f)}
.ep .ep-chip.ep-keyed span{background:var(--ep-accent,#d9480f);color:#fff}
.ep .ep-look{font-size:14px;color:var(--ep-soft,#5b6b7b);margin:6px 0 0;padding:0 14px 12px}
.ep .ep-look label{display:inline-flex;gap:6px;align-items:center;margin:4px 14px 4px 0}
@media (max-width:520px){.ep .ep-stage{height:340px}.ep .ep-chip{width:84px}}
`;
if (typeof document !== 'undefined' && !document.getElementById('ep-player-css')){
  const style = document.createElement('style');
  style.id = 'ep-player-css';
  style.textContent = CSS;
  document.head.appendChild(style);
}

// ================================================================ colours (the feed's stops: red = electron-rich … blue = electron-poor)
const STOPS = [[-1, [40, 90, 235]], [-0.45, [60, 175, 225]], [0, [95, 200, 120]], [0.45, [250, 190, 55]], [1, [230, 50, 40]]];
function densityColour(score){
  const v = Math.max(-1, Math.min(1, score));
  for (let i = 1; i < STOPS.length; i++){
    if (v <= STOPS[i][0]){
      const [v0, c0] = STOPS[i - 1], [v1, c1] = STOPS[i];
      const t = (v - v0) / (v1 - v0);
      return c0.map((x, k) => Math.round(x + (c1[k] - x) * t));
    }
  }
  return STOPS[STOPS.length - 1][1];
}
const BOOST = 1.3; // 3Dmol's lighting dims a translucent surface; brighten the colours to compensate
const hex = (rgb0) => { const rgb = rgb0.map((x) => Math.min(255, Math.round(x * BOOST))); return '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join(''); };
const hexOld = (rgb) => '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join('');

// ================================================================ the knobs (also on the page under "look")
const LOOK0 = {
  surface: 0.45,          // opacity of the space-filling surface (0 = off); kept low so the atoms inside read clearly
  stickRadius: 0.1,
  ballRadius: 0.22,
  arrowRadius: 0.09,
  bg: '#0e151d',
  glideSeconds: 1.5,      // per step when playing
  stepSeconds: 0.7,       // per step when pressing ◀ ▶
};
// bold CPK colours, so each element can be told apart without reading the key (C is a light grey so it shows on the dark background)
const ELEMENT_COLOUR = { C: '#a3acb6', H: '#ffffff', O: '#ff3b30', N: '#2f6bff', S: '#ffd21a', Cl: '#2fd24a', Br: '#c0392b', I: '#9b4dff', P: '#ff8a00', F: '#8ae04a', B: '#ffb5b5' };
// ball sizes follow the real atom sizes (covalent radii, scaled down): H is tiny, Br and I are big
const ELEMENT_RADIUS = { H: 0.17, C: 0.3, N: 0.29, O: 0.28, F: 0.27, Cl: 0.38, S: 0.38, P: 0.38, B: 0.3, Br: 0.44, I: 0.52 };
const KEY_SCALE = 1.6;       // spotlit atoms are drawn bigger, so their letter fits on the ball
const KEY_H_RADIUS = 0.3;    // a hydrogen that takes part is drawn bigger still so it can be seen
// the atoms that only come along for the ride are dimmed by mixing their colour into the background (not by making them
// see-through: 3Dmol drops see-through shapes that sit inside the see-through surface)
const DIM = 0.62;
function dimmed(col, bg){
  const c = parseInt(col.slice(1), 16), b = parseInt(bg.slice(1), 16);
  const ch = (v, sh) => (v >> sh) & 255;
  const mix = (sh) => Math.round(ch(c, sh) * (1 - DIM) + ch(b, sh) * DIM);
  return '#' + [16, 8, 0].map((sh) => mix(sh).toString(16).padStart(2, '0')).join('');
}
const DARK_LETTER = new Set(['C', 'H', 'S', 'Cl', 'F']);   // light balls get a dark letter, dark balls a white one
// arrow colours by what the arrow MEANS (never pure red or blue: those belong to the density colours)
const ARROW_COLOUR = { forms: '#ffd23f', break: '#ff4fd8', proton: '#25e8e8', shift: '#ff8a1f', other: '#ffffff' };
const ROLE_WORD = { forms: 'attacks / bonds', break: 'leaves', proton: 'H\u207a moves', shift: 'shifts' };
const ARROW_WORD = { forms: 'new bond', break: 'bond breaks', proton: 'proton moves', shift: '1,2-shift', other: '' };
const LOOK_KEY = 'ml-ep-look';
const LABEL_MODES = ['off', 'key', 'all'];
function readLook(){
  try { const o = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e){ return {}; }
}
function writeLook(patch){
  try { localStorage.setItem(LOOK_KEY, JSON.stringify({ ...readLook(), ...patch })); } catch (e){ /* private mode etc. */ }
}
const SUP = (c) => (c > 0 ? '\u207a' : c < 0 ? '\u207b' : '');

// ---------------------------------------------------------------- small vector helpers
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const ease = (t) => t * t * (3 - 2 * t);
const xyz = (p) => ({ x: p[0], y: p[1], z: p[2] });
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ================================================================ one player
export async function mountEpisode(host, episode, opts = {}){
  const LOOK = { ...LOOK0, ...(opts.look || {}) }; // each player has its own knobs
  let stepsText = opts.steps || '1-' + episode.frames.length;
  if (stepsText === 'key'){ // the key frame and one either side
    const k = Math.max(0, episode.frames.findIndex((f) => f.key));
    stepsText = Math.max(1, k) + '-' + Math.min(episode.frames.length, k + 2);
  }
  const range = stepsText.split('-').map(Number);
  const first = range[0] - 1, last = range[range.length - 1] - 1;
  const frames = episode.frames.slice(first, last + 1);
  const stripOnly = frames.length;

  host.classList.add('ep');
  host.innerHTML = `
    <div class="ep-sum" hidden></div>
    <div class="ep-stage"><div class="ep-view"></div>
      <div class="ep-badge"></div><div class="ep-ts" hidden>‡ transition state</div>
      <div class="ep-elkey" aria-label="Atom colours"></div>
      <div class="ep-key"><span>rich</span><i></i><span>poor</span></div></div>
    <div class="ep-rolekey" hidden></div>
    <div class="ep-ctl">
      <button type="button" class="back" aria-label="Previous step">◀</button>
      <button type="button" class="next" aria-label="Next step">▶</button>
      <button type="button" class="play primary" aria-label="Play as a glide">▶ Play</button>
      <span class="ep-count" aria-live="polite"></span>
    </div>
    <div class="ep-words"><div class="ep-cap"></div><div class="ep-arrowkey" aria-label="Arrow colours" hidden></div><div class="ep-say"></div></div>
    <div class="ep-hillrow"><svg class="hill" viewBox="0 0 200 86" aria-hidden="true"><path d="${episode.hill.d}"/><circle r="6" cx="0" cy="0"/></svg><span>Energy along the reaction (schematic)</span></div>
    <div class="ep-strip" role="list"></div>
    <details class="ep-look"><summary>Look settings</summary>
      <label>Surface opacity <input type="range" class="o" min="0" max="0.8" step="0.02" value="${LOOK.surface}"></label>
      <label><input type="checkbox" class="arr" checked> Curved arrows</label>
      <label><input type="checkbox" class="spot"> Spotlight the reacting atoms</label>
      <label>Labels <select class="lab"><option value="off">Off</option><option value="key">Key atoms</option><option value="all">All atoms</option></select></label></details>`;
  const $ = (s) => host.querySelector(s);
  const view = $('.ep-view');
  const viewer = $3Dmol.createViewer(view, { backgroundColor: LOOK.bg, antialias: true });

  // state: which frame is shown, and an optional transition in progress
  const saved = readLook();
  const st = { i: 0, from: 0, to: 0, dest: 0, gen: 0, t: 1, anim: null, play: false, token: 0, chain: Promise.resolve(), cam: null, camFrom: null, arrows: true,
    labelMode: LABEL_MODES.includes(saved.labels) ? saved.labels : 'key', labelTexts: [], spotlight: saved.spotlight !== false };
  $('.lab').value = st.labelMode;
  $('.spot').checked = st.spotlight;
  // 1,2-shift close-ups: the shifting atom, the two carbons it moves between, and the arrow's bow, for each shift frame and the frames just before and after
  const shiftInfo = new Map();
  episode.frames.forEach((ef, gi) => {
    const ar = (ef.arrows || []).find((a) => a.meaning === 'shift');
    const sh = (ef.tags || []).find((t) => t.role === 'shift');
    if (!ar || !sh) return;
    const ids = new Set();
    for (const r of [ar.from, ar.to]){
      if (r.atom != null) ids.add(r.atom);
      if (r.lp != null) ids.add(r.lp);
      if (r.bond) r.bond.forEach((x) => ids.add(x));
    }
    const carbons = [...ids].filter((id) => id !== sh.id);
    if (carbons.length === 2) shiftInfo.set(gi, { src: gi, sh: sh.id, c: carbons, ctrl: ar.pts[1] });
  });
  for (const gi of [...shiftInfo.keys()]){
    for (const nb of [gi - 1, gi + 1]) if (nb >= 0 && nb < episode.frames.length && !shiftInfo.has(nb)) shiftInfo.set(nb, shiftInfo.get(gi));
  }
  const tagMaps = frames.map((f) => new Map((f.tags || []).map((t) => [t.id, t])));
  // the spotlight: the atoms that react in this step (the focus atoms and the labelled ones), plus the non-carbon atoms
  // bonded to an incoming or leaving atom, so a whole small group like CN⁻ stays lit and not just its first atom
  const keySets = frames.map((f, n) => {
    const keys = new Set([...(f.focus || []), ...tagMaps[n].keys()]);
    const movers = (f.tags || []).filter((t) => t.role === 'forms' || t.role === 'break').map((t) => t.id);
    for (const b of f.bonds || []){
      for (const [x, y] of [[b.a, b.b], [b.b, b.a]]){
        const el = episode.atoms[y].el;
        if (movers.includes(x) && el !== 'C' && el !== 'H') keys.add(y);
      }
    }
    return keys;
  });

  // ---------------- geometry for a (possibly in-between) moment
  function momentAt(a, b, t){
    const A = frames[a], B = frames[b];
    const k = ease(t);
    const atoms = A.atoms.map((p, id) => {
      const q = B.atoms[id];
      const pos = lerp([p.x, p.y, p.z], [q.x, q.y, q.z], k);
      const src = k < 0.5 ? p : q; // charges and visibility switch half way
      const side = k < 0.5 ? a : b;
      return { id, pos, vis: src.vis, charge: src.charge || 0, tag: tagMaps[side].get(id) || null, key: keySets[side].has(id), score: p.density + (q.density - p.density) * k };
    });
    return { atoms, bonds: (k < 0.5 ? A : B).bonds, arrows: t === 0 ? A.arrows : t === 1 ? B.arrows : [], settled: t === 0 || t === 1 };
  }

  // ---------------- drawing
  async function draw(m, camBlend){
    const my = ++st.token;
    const prev = st.chain; let release; st.chain = new Promise((r) => { release = r; });
    try {
      await prev;
      if (my !== st.token) return; // a newer picture is already waiting
      await drawNow(m, camBlend, my);
    } finally { release(); }
  }
  // What is on screen is only replaced once its replacement is ready, so the picture never goes empty.
  // During a glide only the atoms, bonds, arrows and labels are redrawn; the last surface stays (faded) and a new one is made when the step settles.
  let cur = { model: null, shapes: [], labels: [], labelInfo: [], fixedInfo: [], surf: null, faded: false };
  let scene = cur;
  const addCyl = (spec) => { scene.shapes.push(viewer.addCylinder(spec)); };
  const addArr = (spec) => { scene.shapes.push(viewer.addArrow(spec)); };
  const addLab = (t, spec) => { scene.labels.push(viewer.addLabel(t, spec)); };
  function discard(set, keepSurface){
    try {
      if (set.model) viewer.removeModel(set.model);
      set.shapes.forEach((x) => viewer.removeShape(x));
      set.labels.forEach((x) => viewer.removeLabel(x));
      if (!keepSurface && set.surf != null) viewer.removeSurface(set.surf);
    } catch (e){ /* already gone */ }
  }
  async function drawNow(m, camBlend, my){
    const next = { model: null, shapes: [], labels: [], labelInfo: [], fixedInfo: [], surf: null, faded: false };
    scene = next;
    const shown = m.atoms.filter((a) => a.vis);
    const index = new Map(shown.map((a, n) => [a.id, n]));
    const list = shown.map((a) => ({ elem: episode.atoms[a.id].el, x: a.pos[0], y: a.pos[1], z: a.pos[2], bonds: [], bondOrder: [] }));
    next.model = viewer.addModel();
    next.model.addAtoms(list);
    const towardViewer = camBlend ? unit(lerp(camBlend.from.dir, camBlend.to.dir, camBlend.k)) : (st.cam ? st.cam.dir : null);
    drawAtoms(m, towardViewer, shown, next.model);
    drawBonds(m, index);
    if (st.arrows) drawArrows(m, towardViewer);
    drawLabels(m, !!(camBlend && (camBlend.k > 0.5 ? camBlend.to : camBlend.from).closeup));
    const carried = !m.settled && cur.surf != null && LOOK.surface > 0;
    if (m.settled){
      if (LOOK.surface > 0){
        const colours = shown.map((a) => hex(densityColour(a.score)));
        next.surf = await viewer.addSurface($3Dmol.SurfaceType.VDW, { opacity: LOOK.surface, colorfunc: (at) => colours[at.index] || '#5fc878' }, { model: next.model });
      }
    } else if (carried){
      next.surf = cur.surf; next.faded = cur.faded;
      if (!next.faded){ try { viewer.setSurfaceMaterialStyle(next.surf, { opacity: Math.min(LOOK.surface, 0.3) }); } catch (e){ /* old 3Dmol */ } next.faded = true; }
    }
    if (my !== st.token){ discard(next, carried); return; }   // a newer picture is waiting: drop this one, keep what is on screen
    discard(cur, carried);
    cur = next;
    if (camBlend) applyCamera(camBlend);
    viewer.render();
    if (next.labelInfo.length) arrangeLabels(next, m, !!(camBlend && (camBlend.k > 0.5 ? camBlend.to : camBlend.from).closeup));
  }

  // labels are placed in screen space after the picture is drawn: each takes the first spot (right of its atom, below, above ...) where it covers
  // neither another label nor another atom, so the words never pile up on each other or hide the atoms they name
  function arrangeLabels(set, m, closeup){
    let proj;
    try {
      const ids = m.atoms.filter((a) => a.vis);
      const all = viewer.modelToScreen(ids.map((a) => ({ x: a.pos[0], y: a.pos[1], z: a.pos[2] })));
      proj = new Map(ids.map((a, k) => [a.id, all[k]]));
    } catch (e){ return; }
    const box = viewer.getCanvas().getBoundingClientRect();
    const left = box.left + scrollX, top = box.top + scrollY;
    const H = 20;
    const placed = [];
    const hits = (r, q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0;
    // the letters sit on their atoms and never move; the word labels must keep clear of them
    for (const f of set.fixedInfo){
      const pt = proj.get(f.id);
      if (!pt) continue;
      const W = f.text.length * 6.5 + 10;
      const cy = pt.y - f.dy;
      placed.push({ x0: pt.x - W / 2, x1: pt.x + W / 2, y0: cy - 9, y1: cy + 9 });
    }
    // spotlit atoms are drawn bigger, so the words keep further away from them
    const keyIds = new Set(m.atoms.filter((a) => a.key && spotOn()).map((a) => a.id));
    const atomBoxes = (own) => [...proj].filter(([id]) => id !== own || keyIds.has(id)).map(([id, q]) => { const h = keyIds.has(id) ? 13 : 6; return { x0: q.x - h, x1: q.x + h, y0: q.y - h, y1: q.y + h }; });
    let changed = false;
    for (const info of [...set.labelInfo].sort((x, y) => x.priority - y.priority)){
      const pt = proj.get(info.id);
      if (!pt) continue;
      const W = info.text.length * 6.3 + 14;
      const side = W / 2 + 11;
      const cand = closeup
        ? [[0, -24], [side, -20], [-side, -20], [0, 24], [side, 0], [-side, 0], [0, -46], [0, 46]]
        : [[side, 0], [0, -20], [0, 20], [-side, 0], [W / 2 + 4, -20], [W / 2 + 4, 20], [-(W / 2 + 4), -20], [-(W / 2 + 4), 20], [0, -40], [0, 40], [side, -34], [side, 34]];
      const others = atomBoxes(info.id);
      let best = null;
      for (const [dx, oy] of cand){
        const cx = pt.x + dx, cy = pt.y - oy;
        const r = { x0: cx - W / 2 - 2, x1: cx + W / 2 + 2, y0: cy - H / 2, y1: cy + H / 2 };
        const inside = r.x0 >= left && r.x1 <= left + box.width && r.y0 >= top && r.y1 <= top + box.height;
        if (inside && !placed.some((q) => hits(r, q)) && !others.some((q) => hits(r, q))){ best = { dx, oy, r }; break; }
        if (!best && inside && !placed.some((q) => hits(r, q))) best = { dx, oy, r, soft: true };
      }
      if (!best) best = { dx: cand[0][0], oy: cand[0][1], r: { x0: pt.x, x1: pt.x, y0: pt.y, y1: pt.y } };
      placed.push(best.r);
      if (best.dx !== 0 || best.oy !== 0){
        info.style.screenOffset = { x: best.dx, y: best.oy };
        viewer.setLabelStyle(info.label, info.style);
        changed = true;
      }
    }
    if (changed) viewer.render();
  }

  // labels: Key atoms = the reacting atoms with their role in words (plus every other non-C/H atom when the spotlight is off);
  // All atoms = a symbol on each atom
  const spotOn = () => st.spotlight && st.labelMode !== 'all';
  function labelText(el, a){
    const ch = SUP(a.charge);
    if (st.labelMode === 'all') return el + ch;
    if (a.tag) return a.tag.text;           // plain words, with the real species ("leaving Br\u207b", "incoming CN\u207b")
    if (spotOn()) return '';                // the spotlit atoms already carry their letter; faded ones stay quiet
    if (el !== 'C' && el !== 'H') return el + ch;
    return ch ? el + ch : '';
  }
  // the charge mark on a spotlit atom: its real charge (\u2212 / +) if it has one, otherwise \u03b4\u2212 / \u03b4+ when the
  // electron density there is clearly high or low (the same numbers that colour the surface)
  function chargeMark(a){
    if (a.charge) return a.charge > 0 ? '+' : '\u2212';
    if (a.score >= 0.4) return '\u03b4\u2212';
    if (a.score <= -0.4) return '\u03b4+';
    return '';
  }
  // a letter on each spotlit atom (not on H: the ball is too small, and its word label says what it is)
  // drawn only when a step has settled: every label is a small picture of its own, and redrawing them on each glide frame is slow
  function drawLetters(m){
    if (!spotOn() || st.labelMode === 'off' || !m.settled) return;
    for (const a of m.atoms){
      if (!a.vis || !a.key) continue;
      const el = episode.atoms[a.id].el;
      if (el === 'H') continue;
      addLab(el, { position: xyz(a.pos), fontSize: 12, fontColor: DARK_LETTER.has(el) ? '#0e151d' : '#ffffff', showBackground: false, inFront: true, alignment: 'center' });
      scene.fixedInfo.push({ id: a.id, text: el, dy: 0 });
      // the charge mark floats just above the ball
      const mark = chargeMark(a);
      if (!mark) continue;
      addLab(mark, { position: xyz(a.pos), fontSize: 12, fontColor: '#ffffff', backgroundColor: '#0e151d', backgroundOpacity: 0.6, borderThickness: 0, showBackground: true, inFront: true, alignment: 'center', screenOffset: { x: 0, y: 20 } });
      scene.fixedInfo.push({ id: a.id, text: mark, dy: 20 });
    }
  }
  function drawLabels(m, closeup){
    st.labelTexts = [];
    drawLetters(m);
    if (st.labelMode === 'off') return;
    for (const a of m.atoms){
      if (!a.vis) continue;
      const t = labelText(episode.atoms[a.id].el, a);
      if (!t) continue;
      st.labelTexts.push(t);
      // a role label has an edge in the colour of its arrow; plain element labels stay grey
      const edge = st.labelMode !== 'all' && a.tag && ARROW_COLOUR[a.tag.role] ? ARROW_COLOUR[a.tag.role] : null;
      const shownText = t.replace(/\u207b/g, '\u2212').replace(/\u207a/g, '+');   // the canvas font draws superscript signs too faintly
      const style = { position: xyz(a.pos), fontSize: 11, fontColor: '#ffffff', backgroundColor: '#0e151d', backgroundOpacity: 0.78, borderColor: edge || '#8a96a3', borderThickness: edge ? 2 : 0.6, showBackground: true, inFront: true, alignment: 'center', screenOffset: { x: 0, y: 0 } };
      addLab(shownText, style);
      scene.labelInfo.push({ label: scene.labels[scene.labels.length - 1], style, text: shownText, pos: a.pos, id: a.id, priority: a.tag ? 0 : 1 });
    }
  }

  // atoms as our own spheres: real sizes, bold colours, and (with the spotlight) the atoms that are not reacting faded back.
  // A spotlit atom gets a thin ring, facing the viewer, in the colour of its arrow (gold = attacks, magenta = leaves,
  // cyan = H\u207a moves); the atom under attack, which has no arrow of its own, gets a white one
  const isLit = (a) => !spotOn() || a.key;
  // The balls are the model's own spheres (cheap to draw), styled in groups of the same size; the colour of each comes from
  // a list by atom index. Rings are grouped into one shape per colour (this 3Dmol only honours a whole-shape colour).
  function drawAtoms(m, towardViewer, shown, model){
    const colours = [];
    const bySize = new Map();
    const byColour = new Map();
    const batch = (colour) => {
      if (!byColour.has(colour)){ const sh = viewer.addShape({ color: colour }); scene.shapes.push(sh); byColour.set(colour, sh); }
      return byColour.get(colour);
    };
    shown.forEach((a, n) => {
      const el = episode.atoms[a.id].el;
      const base = ELEMENT_RADIUS[el] || 0.32;
      const r = spotOn() && a.key ? (el === 'H' ? KEY_H_RADIUS : base * KEY_SCALE) : base;
      const colour = ELEMENT_COLOUR[el] || '#cccccc';
      colours[n] = isLit(a) ? colour : dimmed(colour, LOOK.bg);
      if (!bySize.has(r)) bySize.set(r, []);
      bySize.get(r).push(n);
      // rings (like the letters) are drawn once the step settles, not on every glide frame, which keeps the glide smooth
      if (spotOn() && a.key && towardViewer && m.settled) drawRing(batch, a, r + 0.12, towardViewer);
    });
    model.setStyle({}, {});
    for (const [r, idx] of bySize) model.setStyle({ index: idx }, { sphere: { radius: r, colorfunc: (at) => colours[at.index] } });
  }
  function drawRing(batch, a, radius, towardViewer){
    const ringColour = a.tag && ARROW_COLOUR[a.tag.role] ? ARROW_COLOUR[a.tag.role] : '#ffffff';
    const u = defaultRight(towardViewer), v = cross(towardViewer, u);
    const centre = add(a.pos, mul(towardViewer, 0.05));
    const N = 24;
    const at = (k) => { const t = (2 * Math.PI * k) / N; return add(centre, add(mul(u, radius * Math.cos(t)), mul(v, radius * Math.sin(t)))); };
    const sh = batch(ringColour);
    for (let k = 0; k < N; k++) sh.addCylinder({ start: xyz(at(k)), end: xyz(at(k + 1)), radius: 0.035, fromCap: 1, toCap: 1 });
  }

  // bonds as our own cylinders so partial / forming / breaking bonds can look different
  function drawBonds(m, index){
    const lit = new Map(m.atoms.map((a) => [a.id, isLit(a)]));
    const P = new Map(m.atoms.map((a) => [a.id, a.pos]));
    for (const b of m.bonds){
      if (!index.has(b.a) || !index.has(b.b)) continue;
      const p = P.get(b.a), q = P.get(b.b);
      const dashed = b.state !== 'solid';
      const r = LOOK.stickRadius;
      // a bond between two faded atoms fades with them; forming and breaking bonds always stay bright
      const fade = !dashed && !(lit.get(b.a) && lit.get(b.b));
      const stick = b.state === 'forming' ? '#9ec8ff' : b.state === 'breaking' ? '#ffd166' : '#d8dee6';
      const spec = (s, e, rad, alpha) => ({ start: xyz(s), end: xyz(e), radius: rad, color: fade ? dimmed(stick, LOOK.bg) : stick, dashed, dashLength: 0.18, gapLength: 0.14, fromCap: 1, toCap: 1, opacity: alpha });
      if (b.order === 2){
        const axis = unit(sub(q, p));
        const side = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        const off = mul(side, 0.12);
        addCyl(spec(add(p, off), add(q, off), r * 0.7, 1));
        addCyl(spec(sub(p, off), sub(q, off), r * 0.7, b.state === 'forming' ? 0.5 : 1));
      } else {
        addCyl(spec(p, q, b.state === 'partial' || b.state === 'forming' ? r * 0.8 : r, b.state === 'forming' ? 0.7 : 1));
      }
    }
  }

  // curved arrows: a bent line (quadratic curve) with a head; pair = full head, fishhook = half head
  function drawArrows(m, towardViewer){
    for (const a of m.arrows){
      // lift the arrow towards the viewer so it floats in front of the translucent surface instead of sinking into it
      const lift = (p, h) => (towardViewer ? add(p, mul(towardViewer, h)) : p);
      const q0 = a.pts[0], q1 = a.pts[2];
      let q = a.pts[1];
      if (towardViewer){
        // bow the arc sideways in the picture plane (not along the line of sight, where it would look flat), at least 2 A high
        const mid = mul(add(q0, q1), 0.5), chord = sub(q1, q0);
        let side = cross(chord, towardViewer);
        if (len(side) > 1e-3){
          side = unit(side);
          if (dot(side, sub(q, mid)) < 0) side = mul(side, -1);
          q = add(mid, mul(side, Math.max(2.0, 0.8 * len(chord))));
        }
      }
      const p0 = lift(q0, 1.0), c = lift(q, 1.5), p1 = lift(q1, 1.0);
      const N = 18, pts = [];
      for (let k = 0; k <= N; k++){
        const t = k / N;
        pts.push(add(add(mul(p0, (1 - t) ** 2), mul(c, 2 * (1 - t) * t)), mul(p1, t * t)));
      }
      const headFrom = pts[N - 4], tip = pts[N];
      const colour = ARROW_COLOUR[a.meaning] || ARROW_COLOUR.other;
      const thin = a.kind === 'fishhook' ? 0.7 : 1;
      for (const [rad, col, alpha, back] of [[LOOK.arrowRadius * 2.2 * thin, '#0e151d', 0.95, 0.2], [LOOK.arrowRadius * 1.3 * thin, colour, 1, 0]]){
        // the dark halo sits a little behind the colour so it frames it instead of covering it
        const behind = (p) => (towardViewer && back ? sub(p, mul(towardViewer, back)) : p);
        for (let k = 0; k < N - 3; k++) addCyl({ start: xyz(behind(pts[k])), end: xyz(behind(pts[k + 1])), radius: rad, color: col, opacity: alpha, fromCap: 2, toCap: 2 });
      }
      if (a.kind === 'fishhook'){
        // a single barb: half an arrowhead on one side
        const dir = unit(sub(tip, headFrom));
        const side = unit(cross(dir, sub(c, p0)));
        const barb = add(sub(tip, mul(dir, 0.42)), mul(side, 0.26));
        addCyl({ start: xyz(tip), end: xyz(barb), radius: LOOK.arrowRadius * 1.2, color: colour, fromCap: 2, toCap: 2 });
        addCyl({ start: xyz(headFrom), end: xyz(tip), radius: LOOK.arrowRadius, color: colour, fromCap: 2, toCap: 2 });
      } else {
        addArr({ start: xyz(headFrom), end: xyz(add(tip, mul(unit(sub(tip, headFrom)), 0.12))), radius: LOOK.arrowRadius * 1.3, radiusRatio: 3.2, mid: 0.5, color: colour });
      }
    }
  }

  // ---------------- camera: turn so the focus atoms face the viewer, centre on them
  // target view = { centre: [x,y,z] to look at, dir: unit vector from the molecule to the camera, zoom }
  // the direction in which a cloud of points is thinnest (normal of its best-fit plane); for a line, a direction across it
  function planeNormal(pts){
    const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of pts){ const d = sub(p, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
    const times = (v) => C.map((row) => dot(row, v));
    const power = (v0, away) => {
      let v = unit(v0);
      for (let k = 0; k < 60; k++){
        v = times(v);
        for (const a of away) v = sub(v, mul(a, dot(v, a)));
        v = unit(v);
      }
      return v;
    };
    const e1 = power([1, 0.3, 0.2], []);
    const e2 = power([0.2, 1, 0.4], [e1]);
    const n = cross(e1, e2);
    return len(n) < 1e-6 ? [0, 0, 1] : unit(n);
  }
  function closeupFor(f){
    const inf = shiftInfo.get(f.n - 1);
    if (!inf) return null;
    const S = episode.frames[inf.src];
    const P = (fr, id) => [fr.atoms[id].x, fr.atoms[id].y, fr.atoms[id].z];
    const ids = [inf.sh, ...inf.c];
    if (!ids.every((id) => f.atoms[id].vis && S.atoms[id].vis)) return null;
    // look at the plane that holds the two carbons, the moving atom and the arrow's bow, so the arc is seen side-on
    const sp = ids.map((id) => P(S, id));
    let dir = planeNormal([...sp, inf.ctrl]);
    const shown = S.atoms.filter((a) => a.vis);
    const all = mul(shown.reduce((t, a) => add(t, [a.x, a.y, a.z]), [0, 0, 0]), 1 / shown.length);
    const core = mul(sp.reduce(add, [0, 0, 0]), 1 / sp.length);
    if (dot(dir, sub(core, all)) < 0) dir = mul(dir, -1);
    // the line between the two carbons runs left-right on screen, with the arc bowing up
    const chord = sub(sp[2], sp[1]);
    let right = unit(sub(chord, mul(dir, dot(chord, dir))));
    const mid = mul(add(sp[1], sp[2]), 0.5);
    const up = cross(dir, right);
    if (dot(sub(inf.ctrl, mid), up) < 0) right = mul(right, -1);
    const pts = [...ids.map((id) => P(f, id)), inf.ctrl];
    const centre = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
    const reach = Math.max(...pts.map((q) => len(sub(q, centre)))) + 0.9;
    return { centre, dir: unit(dir), right, reach, closeup: true };
  }
  function cameraFor(frameIdx){
    const f = frames[frameIdx];
    const cu = closeupFor(f);
    if (cu) return cu;
    const shown = f.atoms.map((a, id) => ({ a, id })).filter(({ a }) => a.vis);
    const all = mul(shown.reduce((s, { a }) => add(s, [a.x, a.y, a.z]), [0, 0, 0]), 1 / shown.length);
    const foc = f.focus.filter((id) => f.atoms[id].vis);
    const fc = mul(foc.reduce((s, id) => add(s, [f.atoms[id].x, f.atoms[id].y, f.atoms[id].z]), [0, 0, 0]), 1 / foc.length);
    // how far the picture must reach: the focus atoms with a margin, and most of the rest of the molecule
    let reachFocus = 0, reachAll = 0;
    for (const { a, id } of shown){
      const d = len(sub([a.x, a.y, a.z], fc));
      reachAll = Math.max(reachAll, d);
      if (foc.includes(id)) reachFocus = Math.max(reachFocus, d);
    }
    const reach = Math.max(reachFocus + 2.4, 0.62 * reachAll);
    // look at the action side-on: the plane that holds the focus atoms (and the arrows) is turned to face us,
    // so bonds and curved arrows are not seen end-on; the side chosen is the one away from the rest of the molecule
    const pts = foc.map((id) => [f.atoms[id].x, f.atoms[id].y, f.atoms[id].z]);
    for (const ar of f.arrows) for (const q of ar.pts) pts.push(q);
    let dir = planeNormal(pts);
    const outward = sub(fc, all);
    if (dot(dir, outward) < 0) dir = mul(dir, -1);
    if (len(outward) < 0.3 && dot(dir, [0, 0, 1]) < 0) dir = mul(dir, -1);
    return { centre: fc, dir: unit(dir), right: defaultRight(dir), reach };
  }
  // 3Dmol's own view is [x, y, z, zoomDistance, qx, qy, qz, qw]; we build it from the target
  const defaultRight = (z) => unit(cross(Math.abs(z[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], unit(z)));
  function viewArray(target, W = view.clientWidth || 600, H = view.clientHeight || 400){
    const q = quatFacing(target.dir, target.right);
    // 3Dmol keeps its camera 150 units from the origin with a fixed field of view; the number in the view is where the
    // molecule sits along that line. Measured: pixels per Å = 1207 * (stage height / 420) / (150.4 - z).
    // So to fit a radius R (Å) into the shorter side of the stage, the distance 150.4 - z must be 5.75 * R (times H/W when the stage is narrow).
    const dist = 5.75 * (target.reach + 1.4) * Math.max(1, H / W);
    const zoom = 150.4 - dist;
    return [-target.centre[0], -target.centre[1], -target.centre[2], zoom, q[0], q[1], q[2], q[3]];
  }
  function applyCamera(blend){
    const a = blend.from, b = blend.to, k = blend.k;
    let right = lerp(a.right, b.right, k);
    if (len(right) < 0.2) right = b.right; // nearly opposite sides: just take the target's
    const v = viewArray({ centre: lerp(a.centre, b.centre, k), dir: unit(lerp(a.dir, b.dir, k)), right, reach: a.reach + (b.reach - a.reach) * k });
    viewer.setView(v);
  }
  // quaternion that turns the model so `dir` points at the camera (+z on screen); the up direction stays as steady as possible
  function quatFacing(dir, right){
    const z = unit(dir);
    const x = unit(sub(right, mul(z, dot(right, z))));
    const y = cross(z, x);
    // columns of the rotation matrix that takes screen axes to model axes are x, y, z; the view needs its inverse (transpose)
    const R = [[x[0], x[1], x[2]], [y[0], y[1], y[2]], [z[0], z[1], z[2]]];
    return matToQuat(R);
  }
  function matToQuat(R){
    const t = R[0][0] + R[1][1] + R[2][2];
    let w, x, y, z;
    if (t > 0){ const s = Math.sqrt(t + 1) * 2; w = 0.25 * s; x = (R[2][1] - R[1][2]) / s; y = (R[0][2] - R[2][0]) / s; z = (R[1][0] - R[0][1]) / s; }
    else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]){ const s = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2; w = (R[2][1] - R[1][2]) / s; x = 0.25 * s; y = (R[0][1] + R[1][0]) / s; z = (R[0][2] + R[2][0]) / s; }
    else if (R[1][1] > R[2][2]){ const s = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2; w = (R[0][2] - R[2][0]) / s; x = (R[0][1] + R[1][0]) / s; y = 0.25 * s; z = (R[1][2] + R[2][1]) / s; }
    else { const s = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2; w = (R[1][0] - R[0][1]) / s; x = (R[0][2] + R[2][0]) / s; y = (R[1][2] + R[2][1]) / s; z = 0.25 * s; }
    return [x, y, z, w];
  }

  // ---------------- text, counters, strip
  const stripEl = $('.ep-strip');
  const chips = frames.map((f, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ep-chip' + (f.key ? ' ep-keyed' : '');
    b.setAttribute('role', 'listitem');
    b.innerHTML = `<img alt=""><span>${f.n}. ${f.caption}</span>`;
    b.onclick = () => go(n, true);
    stripEl.appendChild(b);
    return b;
  });
  // sections that come and go from step to step keep their space (hidden, not removed) once reserveWords has measured the tallest one
  function hold(el, on){
    if (el.dataset.reserve){ el.hidden = false; el.style.visibility = on ? '' : 'hidden'; el.style.minHeight = el.dataset.reserve + 'px'; }
    else el.hidden = !on;
  }
  function showText(n){
    const f = frames[n];
    $('.ep-cap').textContent = f.caption;
    $('.ep-say').textContent = f.say;
    $('.ep-count').textContent = `step ${f.n} of ${episode.frames.length}`;
    $('.ep-badge').textContent = `${f.n} / ${episode.frames.length}`;
    $('.ep-ts').hidden = !f.ts;
    const els = [...new Set(f.atoms.map((a, id) => (a.vis ? episode.atoms[id].el : null)).filter(Boolean))];
    $('.ep-elkey').innerHTML = els.map((el) => `<span><i style="background:${ELEMENT_COLOUR[el] || '#ccc'}"></i>${el}</span>`).join('');
    const sum = $('.ep-sum');
    sum.textContent = f.n === 1 && episode.summary ? episode.summary : '';
    hold(sum, !!sum.textContent);
    const roles = [...new Set((f.tags || []).map((t) => t.role).filter(Boolean))];
    const rk = $('.ep-rolekey');
    rk.innerHTML = roles.length ? 'Label edges: ' + roles.map((r) => `<span><i style="border-color:${ARROW_COLOUR[r]}"></i>${ROLE_WORD[r]}</span>`).join('') : '';
    hold(rk, roles.length > 0);
    const seen = new Set(), key = [];
    for (const ar of f.arrows){ const l = ar.label || ARROW_WORD[ar.meaning] || ''; if (l && !seen.has(l)){ seen.add(l); key.push(`<span><i style="background:${ARROW_COLOUR[ar.meaning] || ARROW_COLOUR.other}"></i>${l}</span>`); } }
    const ak = $('.ep-arrowkey'); ak.innerHTML = key.join(''); hold(ak, key.length > 0);
    chips.forEach((c, k) => { c.setAttribute('aria-current', String(k === n)); });
    // bring the chip into view by scrolling the strip itself: scrollIntoView would also scroll the PAGE (the strip can be off screen), which is a jump
    { const cr = chips[n].getBoundingClientRect(), sr = stripEl.getBoundingClientRect(); if (cr.left < sr.left || cr.right > sr.right) stripEl.scrollLeft += (cr.left - sr.left) - (sr.width - cr.width) / 2; }
    // the ball on the energy hill
    const path = host.querySelector('svg.hill path'), ball = host.querySelector('svg.hill circle');
    const x = episode.hill.stops[f.hill] ?? 8;
    const L = path.getTotalLength();
    let lo = 0, hi = L;
    for (let it = 0; it < 24; it++){ const mid = (lo + hi) / 2; if (path.getPointAtLength(mid).x < x) lo = mid; else hi = mid; }
    const p = path.getPointAtLength(lo);
    ball.setAttribute('cx', p.x); ball.setAttribute('cy', p.y - 6);
    $('.back').disabled = n === 0;
    $('.next').disabled = n === frames.length - 1;
  }

  // ---------------- moving between steps
  function stop(){ st.gen++; if (st.anim) cancelAnimationFrame(st.anim); st.anim = null; }
  // a glide in progress is finished on the spot (the picture jumps to where it was heading), so fast clicking works
  function settle(){
    if (!st.anim) return;
    stop();
    st.i = st.dest; st.cam = cameraFor(st.i); showText(st.i);
  }
  function go(n, quick){
    settle(); stop(); st.play = false; $('.play').textContent = '▶ Play';
    transition(n, LOOK.stepSeconds);
  }
  function transition(n, seconds, done){
    const a = st.i, b = n;
    const gen = ++st.gen;
    st.dest = b;
    if (reduceMotion() || seconds <= 0 || a === b){
      st.i = b; showText(b);
      draw(momentAt(b, b, 1), { from: cameraFor(b), to: cameraFor(b), k: 1 });
      if (done) done();
      return;
    }
    showText(b);
    const camA = st.cam || cameraFor(a), camB = cameraFor(b);
    const t0 = performance.now();
    let busy = false;
    const tick = async (now) => {
      const t = Math.min(1, (now - t0) / (seconds * 1000));
      if (!busy){
        busy = true;
        await draw(momentAt(a, b, t), { from: camA, to: camB, k: ease(t) });
        busy = false;
      }
      if (gen !== st.gen) return;
      if (t < 1){ st.anim = requestAnimationFrame(tick); return; }
      st.anim = null; st.i = b; st.cam = camB;
      await draw(momentAt(b, b, 1), { from: camB, to: camB, k: 1 });
      if (gen === st.gen && done) done();
    };
    st.anim = requestAnimationFrame(tick);
  }
  $('.back').onclick = () => { settle(); go(Math.max(0, st.i - 1)); };
  $('.next').onclick = () => { settle(); go(Math.min(frames.length - 1, st.i + 1)); };
  $('.play').onclick = () => {
    if (st.play){ st.play = false; stop(); $('.play').textContent = '▶ Play'; return; }
    st.play = true; $('.play').textContent = '❚❚ Pause';
    const step = () => {
      if (!st.play) return;
      if (st.i >= frames.length - 1){
        st.i = 0; showText(0);
      }
      transition(st.i + 1, LOOK.glideSeconds, () => { if (st.i >= frames.length - 1){ st.play = false; $('.play').textContent = '▶ Play'; } else setTimeout(step, 450); });
    };
    stop(); step();
  };
  $('.o').oninput = (e) => { LOOK.surface = Number(e.target.value); draw(momentAt(st.i, st.i, 1)); refreshThumbs(); };
  $('.lab').onchange = (e) => { st.labelMode = e.target.value; writeLook({ labels: st.labelMode }); draw(momentAt(st.i, st.i, 1)); };
  $('.arr').onchange = (e) => { st.arrows = e.target.checked; draw(momentAt(st.i, st.i, 1)); };
  $('.spot').onchange = (e) => { st.spotlight = e.target.checked; writeLook({ spotlight: st.spotlight }); draw(momentAt(st.i, st.i, 1)); };
  // keyboard: arrows step
  host.tabIndex = 0;
  host.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') $('.next').click(); if (e.key === 'ArrowLeft') $('.back').click(); });
  // dragging turns the model: once the user touches it, the camera stops fighting them
  view.addEventListener('pointerdown', () => { settle(); stop(); st.play = false; $('.play').textContent = '▶ Play'; st.cam = null; });

  // ---------------- thumbnails (one off-screen viewer, drawn once)
  async function refreshThumbs(){
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:184px;height:120px';
    document.body.appendChild(holder);
    const tv = $3Dmol.createViewer(holder, { backgroundColor: LOOK.bg, antialias: true });
    for (let n = 0; n < frames.length; n++){
      const m = momentAt(n, n, 1);
      const shown = m.atoms.filter((a) => a.vis);
      tv.removeAllModels(); tv.removeAllSurfaces(); tv.removeAllShapes();
      const model = tv.addModel();
      model.addAtoms(shown.map((a) => ({ elem: episode.atoms[a.id].el, x: a.pos[0], y: a.pos[1], z: a.pos[2], bonds: [], bondOrder: [] })));
      model.setStyle({}, { sphere: { radius: 0.3, colorfunc: (at) => ELEMENT_COLOUR[at.elem] || '#ccc' } });
      for (const el of Object.keys(ELEMENT_RADIUS)) model.setStyle({ elem: el }, { sphere: { radius: ELEMENT_RADIUS[el] * 1.2, color: ELEMENT_COLOUR[el] } });
      const colours = shown.map((a) => hex(densityColour(a.score)));
      if (LOOK.surface > 0) await tv.addSurface($3Dmol.SurfaceType.VDW, { opacity: Math.max(0.4, LOOK.surface), colorfunc: (at) => colours[at.index] }, {});
      const cam = cameraFor(n);
      tv.setView(viewArray({ ...cam, reach: cam.reach * 1.1 }, 184, 120));
      tv.render();
      await new Promise((r) => requestAnimationFrame(r));
      chips[n].querySelector('img').src = tv.pngURI();
    }
    tv.clear(); holder.remove();
  }

  // The caption and the explanation differ in length from step to step. Left alone, the box grows and shrinks, so the picture, the
  // step buttons and everything below jump on every step (on a phone the Next button slid out from under the finger). Reserve the
  // height of the longest step once (and again when the width changes and the lines wrap differently).
  function reserveWords(){
    const cur = st.i || 0;
    const cap = $('.ep-cap'), say = $('.ep-say'), parts = ['.ep-sum', '.ep-rolekey', '.ep-arrowkey'].map((q) => $(q));
    for (const el of [cap, say, ...parts]){ el.style.minHeight = ''; el.style.visibility = ''; delete el.dataset.reserve; }
    const most = new Map([cap, say, ...parts].map((el) => [el, 0]));
    for (let n = 0; n < frames.length; n++){
      showText(n);
      for (const [el, h] of most) if (!el.hidden) most.set(el, Math.max(h, el.offsetHeight));
    }
    for (const [el, h] of most){ if (!h) continue; el.style.minHeight = h + 'px'; if (parts.includes(el)) el.dataset.reserve = String(h); }
    showText(cur);
  }
  // ---------------- go
  reserveWords();
  showText(0);
  st.cam = cameraFor(0);
  await draw(momentAt(0, 0, 1), { from: st.cam, to: st.cam, k: 1 });
  viewer.resize();
  const onResize = () => { reserveWords(); viewer.resize(); viewer.render(); };
  window.addEventListener('resize', onResize);
  refreshThumbs().catch((e) => console.warn('thumbnails skipped', e));
  const api = { st, go, settle, viewer, frames, draw, momentAt, cameraFor, viewArray, resize: onResize, destroy(){ stop(); st.play = false; window.removeEventListener('resize', onResize); try { viewer.clear(); } catch (e){ /* already gone */ } host.innerHTML = ''; } };
  host.__ep = api;
  return api;
}

