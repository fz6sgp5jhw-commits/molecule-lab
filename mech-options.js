// What the mechanism viewer needs to play one result of the engine: which template, which atom has which role,
// which optional frames apply, and the words. Used by BOTH the Lab (reactions-ui.js) and the lessons
// (the Life Tracker's study/lab/embed.js), so a "Watch" button shows the same steps in either place (T8, one engine).
// Nothing here touches the page: the screen passes in what only it knows (names, result card, offers).

import { analyse, buildProduct } from './reactivity.js';
import { findSolvent } from './reagents.js';
import { TEMPLATES, PRELUDES, ACTIVATION, ADD_TEMPLATES } from './mech-templates.js';

export const CLS_TEXT = { methyl: 'methyl', 1: '1°', 2: '2°', 3: '3°', vinyl: 'vinyl', aryl: 'aryl' };
const RAD_CLS = ['methyl', '1°', '2°', '3°', '3°'];
const X2 = { Br: 'Br₂', Cl: 'Cl₂', I: 'I₂', F: 'F₂' };
// what a screen may leave out
const SCREEN = { productName: '', resultCard: null, onResult(){}, offer: null };

// ---------- additions (alkenes, alkynes, dienes, Diels–Alder, epoxides) ----------
// the viewer template for this result's addition row (null when the row names none)
export const addTemplateOf = (res) => (res && res.addition && ADD_TEMPLATES[res.addition.template]) || null;
// run = { OCL, res, r, p, out }: the engine's result, the reagent, the chosen product and its pathway.
// screen = what only the caller knows: { productName, resultCard, onResult, offer }.
export function additionOptions(run, texts, screen = {}){
  const { OCL, res, r, p, out } = run;
  const a = res.addition, entry = addTemplateOf(res);
  const m = res.subMol.getCompactCopy(); m.ensureHelperArrays(OCL.Molecule.cHelperRings);
  const carbons = (x) => { let n = 0; for (let i = 0; i < m.getConnAtoms(x); i++) if (m.getAtomicNo(m.getConnAtom(x, i)) === 6) n++; return n; };
  const [x, y] = out.alkene || [];
  const other = (q) => (q === x ? y : x);
  const flags = { ...(entry.flags || {}), major: p.rank === 'major', multi: out.alkenes > 1 };
  const notes = res.reasons || [];
  flags.tie = ['markovnikov_tie', 'boron_tie', 'epoxide_tie', 'epoxide_acid_mixed', 'alkyne_hx_tie', 'alkyne_two_ketones'].some((k) => notes.includes(k));
  const roles = {};
  const X = r.x || (r.nu && r.nu.smiles) || 'Br';
  const tokens = {}, virt = {};
  const vars = { Reagent: r.label, X, Xm: X + '⁻', X2: X2[X] || X + '₂', rank: p.rank || '', via: p.via || '', cat: 'metal' };
  const cls = (q) => CLS_TEXT[Math.min(3, carbons(q))] || `${carbons(q)}°`;
  const meter = (q) => Math.max(1, Math.min(4, carbons(q) + 1)); // 1° → 2 … 3° → 4 (schematic)
  const t = entry.t, tpl = a.template;
  if (tpl === 'addHX' || tpl === 'hydration'){
    roles.a = p.protonated; roles.b = other(p.protonated); roles.ca = roles.b; roles.c = p.centre ?? roles.b;
    if (['H', 'alkyl', 'ring'].includes(p.shift)){ flags.shift = true; flags['shift' + { H: 'H', alkyl: 'Alkyl', ring: 'Ring' }[p.shift]] = true; roles.n = p.centre; roles.g = p.group ?? null; }
    flags.canShift = (out.cations || []).some((c) => ['H', 'alkyl', 'ring'].includes(c.shift));
    const water = !!flags.water;
    virt.e = { atom: 'H' };
    virt.ex = water ? { atom: 'O', rest: 'H₂' } : { atom: X };
    virt.nu = water ? { atom: 'O', rest: 'H₂' } : { atom: X };
    Object.assign(tokens, { exDelta: water ? '' : 'δ−', exBound: water ? '+' : '', exFree: water ? '' : '−', nu: water ? '' : '−', nuAfter: water ? '+' : '', nuRestOx: 'H₂', nuRestR: 'H', c0: meter(roles.b), c1: p.cationCarbons ? Math.max(1, Math.min(4, p.cationCarbons + 1)) : meter(roles.c) });
    Object.assign(vars, { Nu: water ? 'H₂O' : X + '⁻', exGone: water ? 'H₂O' : X + '⁻', cation: cls(roles.b), cation2: p.cationCarbons ? CLS_TEXT[p.cationCarbons] || `${p.cationCarbons}°` : cls(roles.c) });
  } else if (tpl === 'halonium' || tpl === 'halohydrin'){
    roles.b = p.attack ?? y; roles.a = other(roles.b); roles.ca = roles.b;
    const water = !!flags.water;
    virt.e = { atom: X }; virt.ex = { atom: X };
    virt.nu = water ? { atom: 'O', rest: 'H₂' } : { atom: X };
    Object.assign(tokens, { nu: water ? '' : '−', nuAfter: water ? '+' : '', nuDelta: water ? 'δ+' : 'δ−', nuRestOx: 'H₂', nuRestR: 'H' });
    vars.Nu = water ? 'H₂O' : X + '⁻';
  } else if (tpl === 'hbrRadical'){
    roles.a = p.brOn; roles.b = p.centre; roles.ca = roles.b;
    virt.i1 = { atom: 'RO' }; virt.i2 = { atom: 'OR' }; virt.e = { atom: 'H' }; virt.ex = { atom: 'Br' }; virt.w1 = { atom: 'H' }; virt.w2 = { atom: 'Br' };
    tokens.c0 = meter(roles.b); vars.radical = cls(roles.b);
  } else if (tpl === 'radicalHalogenation'){
    roles.a = p.centre; roles.ca = p.centre;
    virt.e = { atom: 'H' }; for (const k of ['i1', 'i2', 'w1', 'w2']) virt[k] = { atom: X };
    flags.quizH = a.regio === 'weakest-ch' && p.rank === 'major';
    tokens.c0 = Math.max(1, Math.min(4, (p.radicalClass ?? 1) + 1)); vars.radical = RAD_CLS[p.radicalClass ?? 1];
  } else if ((tpl === 'hydroboration' || tpl === 'hydroborationBorane')){
    roles.a = p.regio ?? x; roles.b = other(roles.a); roles.ca = roles.a;
    virt.e = { atom: 'BH₂' }; virt.ex = { atom: 'H' };
    if (tpl === 'hydroboration'){ virt.e2 = { atom: 'O' }; virt.e3 = { atom: 'OH' }; }   // the HOO⁻ of the oxidation
  } else if (tpl === 'hydrogenation' || tpl === 'epoxidation' || tpl === 'ozonolysis'){
    roles.a = x; roles.b = y; roles.ca = x;
    if (tpl === 'hydrogenation'){ virt.e = { atom: 'H' }; virt.ex = { atom: 'H' }; tokens.cat = 'metal surface'; }
    if (tpl === 'epoxidation'){ virt.e = { atom: 'O' }; virt.ex = { atom: 'O' }; virt.e2 = { atom: 'C', rest: '(R)' }; virt.e3 = { atom: 'O' }; virt.e4 = { atom: 'H' }; }
    if (tpl === 'ozonolysis'){ virt.e = { atom: 'O' }; virt.ex = { atom: 'O' }; }
  } else if (tpl === 'dihydroxylation' || tpl === 'dihydroxylationMn'){
    roles.a = x; roles.b = y; roles.ca = x;
    const mn = !!flags.mn;
    virt.e = { atom: 'O' }; virt.ex = { atom: 'O' }; virt.e2 = { atom: mn ? 'Mn' : 'Os', rest: 'O₂' };
    tokens.metalCharge = mn ? '−' : '';
    vars.Metal = mn ? 'Mn' : 'Os';
  } else if (tpl === 'oxymercuration'){
    roles.b = p.centre; roles.a = p.protonated; roles.ca = roles.b;
    virt.e = { atom: 'Hg', rest: 'OAc' }; virt.ex = { atom: 'OAc' }; virt.nu = { atom: 'O', rest: 'H₂' };
    Object.assign(vars, { X: 'HgOAc', Nu: 'H₂O' });
  } else if (tpl === 'allylic'){
    roles.a = p.centre; roles.ca = p.centre; roles.d = p.brOn;
    roles.b = m.getBond(x, roles.a) >= 0 ? x : y; roles.c = other(roles.b);
    flags.far = p.brOn !== p.centre;
    // more than one allylic H position in the top group → the tap quiz has no single answer
    flags.tie = new Set((out.products || []).filter((q) => q.rank !== 'minor').map((q) => q.centre)).size > 1;
    virt.e = { atom: 'H' }; for (const k of ['i1', 'i2', 'w1', 'w2']) virt[k] = { atom: 'Br' };
    tokens.c0 = meter(roles.a); vars.radical = cls(roles.a); vars.X = 'Br';
  } else if (tpl === 'oxidativeCleavage' || tpl === 'oxidativeCleavageMn'){
    roles.a = x; roles.b = y; roles.ca = x;
    const mn = !!flags.mn, h = (q) => m.getAllHydrogens(q);
    flags.co2A = mn && h(x) === 2; flags.co2B = mn && h(y) === 2;
    flags.anyH = !!(h(x) || h(y));
    virt.e = { atom: 'O' }; virt.ex = { atom: 'O' };
    if (h(x)) virt.e2 = { atom: 'O', rest: flags.co2A ? '' : 'H' };
    if (h(y)) virt.e3 = { atom: 'O', rest: flags.co2B ? '' : 'H' };
    vars.Reagent = mn ? 'hot KMnO₄' : 'O₃, then H₂O₂';
  } else if (tpl === 'acetylide'){
    roles.a = x; roles.b = y;
    virt.e = { atom: 'H' }; virt.nu = { atom: 'N', rest: 'H₂' };
    vars.Nu = 'NH₂⁻';
  } else if (tpl === 'alkyneHX' || tpl === 'alkyneHX2'){
    roles.a = p.protonated; roles.b = p.centre; roles.ca = roles.b;
    virt.e = { atom: 'H' }; virt.ex = { atom: X }; virt.nu = { atom: X }; virt.i1 = { atom: X }; virt.i2 = { atom: 'H' };
    vars.Nu = X + '⁻';
  } else if (tpl === 'alkyneX2' || tpl === 'alkyneX2two'){
    roles.b = p.attack ?? y; roles.a = other(roles.b); roles.ca = roles.b;
    virt.e = { atom: X }; virt.ex = { atom: X }; virt.nu = { atom: X }; virt.i1 = { atom: X }; virt.i2 = { atom: X };
    vars.Nu = X + '⁻';
  } else if (tpl === 'alkyneHydration'){
    roles.a = p.protonated; roles.b = p.centre; roles.ca = roles.b;
    virt.e = { atom: 'Hg' }; virt.nu = { atom: 'O', rest: 'H₂' }; virt.i1 = { atom: 'H' }; virt.i2 = { atom: 'O', rest: 'H₂' };
    Object.assign(vars, { X: 'Hg', Nu: 'H₂O' });
  } else if (tpl === 'alkyneHydroboration'){
    roles.a = p.regio; roles.b = p.protonated; roles.ca = roles.a;
    virt.e = { atom: 'BH₂' }; virt.ex = { atom: 'H' }; virt.i1 = { atom: 'H' };
  } else if (tpl === 'lindlar' || tpl === 'alkyneHydrogenation'){
    roles.a = x; roles.b = y; roles.ca = x;
    for (const k of ['e', 'ex', 'i1', 'i2']) virt[k] = { atom: 'H' };
    tokens.cat = tpl === 'lindlar' ? 'Lindlar catalyst' : 'Pd surface'; vars.cat = tokens.cat;
  } else if (tpl === 'dissolvingMetal'){
    roles.a = x; roles.b = y; roles.ca = x;
    const M0 = /Li/.test(r.label) || /^Li/i.test(String(r.text || '')) ? 'Li' : 'Na';
    virt.e = { atom: 'H' }; virt.ex = { atom: 'H' }; virt.i1 = { atom: M0 }; virt.i2 = { atom: M0 };
    virt.w1 = { atom: 'N', rest: 'H₂' }; virt.w2 = { atom: 'N', rest: 'H₂' };
  } else if (tpl === 'alkyneOzonolysis'){
    roles.a = x; roles.b = y; roles.ca = x;
    virt.e = { atom: 'O' }; virt.ex = { atom: 'O' }; virt.e2 = { atom: 'O', rest: 'H' }; virt.e3 = { atom: 'O', rest: 'H' };
  } else if (tpl === 'doubleElim'){
    const el = out.elim;
    Object.assign(roles, { a: el.h1, b: el.c1, x1: el.x1, h2: el.h2, c2: el.c2, x2: el.x2, t: el.t, ca: el.c1 });
    flags.term = el.t != null; flags.workup = el.t != null && !(notes || []).includes('needs_water_workup');
    flags.acetylide = flags.term && !flags.workup;
    virt.e = { atom: 'H' }; virt.ex = { atom: 'H' }; virt.i1 = { atom: 'H' };
    virt.nu = { atom: 'N', rest: 'H₂' }; virt.w1 = { atom: 'N', rest: 'H₂' }; virt.i2 = { atom: 'N', rest: 'H₂' };
    vars.X = m.getAtomLabel(el.x1); vars.Nu = 'NH₂⁻';
  } else if (tpl === 'dieneHX'){
    Object.assign(roles, { a: p.protonated, b: p.cation, m3: p.middle, y: p.far, ca: p.cation });
    flags.far = !!p.addFar; roles.d = flags.far ? p.far : p.cation;
    virt.e = { atom: 'H' }; virt.ex = { atom: X }; virt.nu = { atom: X };
    vars.Nu = X + '⁻';
  } else if (tpl === 'dielsAlder'){
    const da = out.da;
    Object.assign(roles, { d1: da.d1, d2: da.d2, d3: da.d3, d4: da.d4, f1: da.f1, f2: da.f2, a: da.f1, b: da.f2, ca: da.f1 });
    flags.endo = notes.includes('da_endo');
    Object.assign(tokens, { philePartial: da.yne ? 'ptriple' : 'pdouble', phileAfter: da.yne ? 'double' : 'single' });
  } else if (tpl === 'epoxideOpening'){
    const ep = out.epoxide;
    roles.ca = p.attack; roles.lg = ep.o; roles.b = ep.c.find((q) => q !== p.attack); roles.c = p.attack;
    const acid = a.row === 'epoxide_acid';
    flags.acid = acid;
    virt.nu = acid ? { atom: 'O', rest: 'H₂' } : { atom: 'O', rest: 'H' };
    virt.hx = { atom: 'OH₂' };
    Object.assign(tokens, { nu: acid ? '' : '−', nuAfter: acid ? '+' : '', nuDelta: acid ? 'δ+' : 'δ−', lgLabel: acid ? 'OH' : 'O', lgOn: acid ? '+' : '', lgAfter: acid ? '' : '−', nuRestOpen: acid ? 'H₂' : 'H' });
    vars.Nu = acid ? 'H₂O' : 'HO⁻';
  }
  // faces (stereo additions): tier 0 = the faces are alike; 3 = not decided
  const tier = out.face ? out.face.tier : null;
  flags.faceSame = tier === 0; flags.faceMix = tier === 3;
  vars.stereo = addStereo(p, a, out);
  const site = { ca: roles.ca, lgAtom: roles.lg ?? null };
  return {
    OCL, mol: m, site, roles, flags, tokens, virt, template: trimShow(t, virt), texts, labels: {},
    vars, ...SCREEN, ...screen,
  };
}
// reagent atoms this case doesn't have (no virt entry, e.g. no OH on a cut carbon with no H) are left out of `show`
function trimShow(t, virt){
  const opt = ['e2', 'e3'];
  if (opt.every((r) => virt[r] || !t.frames.some((f) => (f.show || []).includes(r)))) return t;
  return { ...t, frames: t.frames.map((f) => (f.show ? { ...f, show: f.show.filter((r) => !opt.includes(r) || virt[r]) } : f)) };
}
// one sentence about this product's stereo, from the engine's labels (never worked out here)
export function addStereo(p, a, out){
  const flat = /cation|radical/.test(a.intermediate);
  const S = { racemic: flat ? 'Racemic (±): the flat intermediate is attacked from both faces equally.' : 'Racemic (±): the mirror-image product forms in equal amounts (the reagent can start on either face).',
    meso: 'Meso: the product has a mirror plane, so it is achiral.', achiral: 'No stereocentre, only cis/trans on the ring.',
    single: 'One stereoisomer: the starting material was one enantiomer.', relative: 'Only the relative configuration is known (the start was drawn without wedges).',
    mixture: 'A mixture of stereoisomers forms.', ez: 'No stereocentre, but the new C=C forms as both E and Z (drawn without E/Z).',
    transX: 'Trans (E): the two halogens add anti, so they sit on opposite sides of the C=C.', cisAlkene: 'Cis (Z): both H\u2019s came from the same face (syn).',
    transAlkene: 'Trans (E): the two H\u2019s are on opposite sides.' };
  let t = p.stereo ? S[p.stereo] || '' : 'No new stereocentre.';
  const f = out.face;
  if (f && f.tier === 1) t += ` Face: computed from the 3D shape (the other face is ${f.ratio.toFixed(1)}× more crowded).`;
  else if (f && f.tier === 2) t += ' Face: course rule, anti to the group on the neighbouring stereocentre.' + (a.closeCall ? ' Close call: the 3D shape showed only a small difference between the faces.' : '');
  else if (f && f.tier === 3) t += ' Face: not decided, so both faces are shown (diastereomers).';
  return t;
}

// ---------- SN1 / SN2 / E1 / E2, and turning an alcohol into a leaving group first ----------
const SUB = '₀₁₂₃₄₅₆₇₈₉';
export const subs = (s) => s.replace(/\d/g, (d) => SUB[d]);
export const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
// Alcohol activation before the main mechanism: which prelude, and how the activated leaving group is drawn
const PRELUDE_OF = { HX: 'protonate', acid: 'protonate', PBr3: 'pbr3', SOCl2: 'socl2' };
const ACTIVATED = {
  protonate: { label: 'OH₂', LG: 'OH₂⁺', LGion: 'H₂O (neutral water)', bound: '+', free: '' },
  pbr3: { label: 'O(H)PBr₂', LG: 'O(H)PBr₂⁺', LGion: 'HOPBr₂ (neutral)', bound: '+', free: '' },
  socl2: { label: 'OS(O)Cl', LG: 'OS(O)Cl', LGion: '⁻OS(O)Cl (it falls apart into SO₂ + Cl⁻)', bound: '', free: '−' },
};
const ACT_ATOMS = { PBr3: [{ atom: 'P', rest: 'Br₂' }, { atom: 'Br' }], SOCl2: [{ atom: 'S', rest: '(O)Cl' }, { atom: 'Cl' }], TsCl: [{ atom: 'Ts' }, { atom: 'Cl' }], MsCl: [{ atom: 'Ms' }, { atom: 'Cl' }] };
export const LG_ION = { OTs: 'TsO⁻', OMs: 'MsO⁻', OSO2R: 'a sulfonate anion' };
export function speciesText(OCL, r){
  if (r.species) return r.species;
  if (r.smiles && r.smiles[0]){
    try {
      const m = OCL.Molecule.fromSmiles(r.smiles[0]);
      let q = 0; for (let a = 0; a < m.getAllAtoms(); a++) q += m.getAtomCharge(a);
      if (q < 0) return subs(m.getMolecularFormula().formula) + '⁻';
    } catch {}
    return r.label;
  }
  return 'Nu';
}
// The prepared substrate (same atom indices as the engine's site), as a fresh copy for the viewer
function subMol(run){ const c = (run.an || analyse(run.OCL, run.sub || run.mol)).mol.getCompactCopy(); c.ensureHelperArrays(run.OCL.Molecule.cHelperRings); return c; }
// run also has { pw, solvent, mol } (sub: the substrate when it isn't the drawing; an: its analysis, if already made)
export function mechOptions(run, texts, cat, screen = {}){
  const { OCL, res, r, p, out, pw } = run, site = res.site;
  const m = subMol(run);
  const S = texts.stereo;
  const prelude = site.lg === 'OH' ? PRELUDE_OF[r.act] : null;
  const act = prelude && ACTIVATED[prelude];
  // nucleophile: the reagent's attaching atom; an activator's halide comes as X⁻
  const nuMol = r.nu ? (r.nu.mol || OCL.Molecule.fromSmiles(r.nu.smiles)) : null;
  const nuAtom = nuMol ? nuMol.getAtomLabel(r.nu.atom) : '';
  // a drawn, uncatalogued reagent is named by its formula; its R group is just "R"
  const rLabel = r.id === 'custom' ? subs(r.formula || '?') : r.label;
  const sp = speciesText(OCL, r);
  const Nu = r.box === 'activator' ? (nuAtom ? nuAtom + '⁻' : '') : r.id === 'custom' && !sp.endsWith('⁻') ? rLabel : sp;
  const nuCharged = Nu.endsWith('⁻');
  const R0 = r.id === 'water' ? 'H' : r.id === 'custom' ? 'R' : (r.label.replace(/OH$/, '') || r.label);
  // base: E2 → the reagent; E1 → the solvent (a weak base; water for acid dehydration). An aprotic
  // solvent (DMSO…) isn't a base, so there the reagent's anion takes the β-H (course rule for 3° benzylic + CN⁻)
  const solv = findSolvent(cat, run.solvent) || { label: 'solvent' };
  const reagentBase = pw === 'E2' || (pw === 'E1' && solv.type === 'aprotic' && r.nu && r.box !== 'activator');
  const Base = reagentBase ? speciesText(OCL, r) : r.act === 'acid' ? 'H₂O' : solv.label;
  const baseCharged = reagentBase && Base.endsWith('⁻');
  const baseAtom = reagentBase ? (nuAtom || 'N') : 'O';
  // roles and flags
  const roles = { ca: site.ca, lg: site.lgAtom, c: site.ca, cb: null, n: null, g: null, ab: null, y: null };
  const flags = { major: p.rank === 'major', activated: !!act, nuNeutral: !nuCharged, e1: pw === 'E1', hofmann: pw === 'E2' && /Hofmann/.test(p.via || '') };
  const cations = (out && out.cations) || [];
  if (pw === 'SN1' || pw === 'E1'){
    roles.c = p.centre ?? site.ca;
    if (['H', 'alkyl', 'ring'].includes(p.shift)){
      flags.shift = true; flags['shift' + { H: 'H', alkyl: 'Alkyl', ring: 'Ring' }[p.shift]] = true;
      roles.n = p.centre; roles.g = p.group ?? null;
    }
    flags.canShift = cations.some((c) => ['H', 'alkyl', 'ring'].includes(c.shift));
    const al = cations.find((c) => c.shift === 'allylic');
    if (site.allylic && al){
      flags.allylic = true; roles.y = al.centre;
      for (let i = 0; i < m.getConnAtoms(site.ca); i++){ const b = m.getConnAtom(site.ca, i); for (let j = 0; j < m.getConnAtoms(al.centre); j++) if (m.getConnAtom(al.centre, j) === b) roles.ab = b; }
      flags.allylicFar = p.shift === 'allylic';
    }
  }
  if (pw === 'E1' || pw === 'E2') roles.cb = p.beta ?? null;
  // cation classes and the stability meter (from the rule-based cation score, not a calculation)
  const cation = CLS_TEXT[site.cls] + (site.allylic ? ' allylic' : site.benzylic ? ' benzylic' : '');
  const cation2 = flags.shift ? CLS_TEXT[p.cationCarbons] || `${p.cationCarbons}°` : cation;
  const meterOf = (sc) => Math.max(1, Math.min(4, (sc ?? 2) - 1));
  // leaving group as drawn, and what leaves
  const LG = act ? act.LG : site.lg;
  const LGion = act ? act.LGion : LG_ION[site.lg] || `${site.lg}⁻`;
  const tokens = {
    nu: nuCharged ? '−' : '', nuAfter: nuCharged ? '' : '+', nuDelta: nuCharged ? 'δ−' : 'δ+',
    nuRestOx: R0 === 'H' ? 'H₂' : `(H)(${R0})`, nuRestR: R0 === 'H' ? 'H' : `(${R0})`,
    base: baseCharged ? '−' : '', baseH: baseCharged ? '' : '+',
    baseRestH: baseCharged ? `(${Base.replace('⁻', '')}H)` : Base === 'H₂O' ? '(H₃O⁺)' : /OH$/.test(Base) ? `(${Base}₂⁺)` : `(${Base}–H⁺)`,
    lgBound: act ? act.bound : '', lgFree: act ? act.free : '−',
    c0: meterOf(site.cationScore), c1: meterOf(p.cationScore ?? site.cationScore),
  };
  const virt = {
    nu: { atom: nuAtom || '?', rest: nuCharged ? (nuMol && nuMol.getAtoms() > 1 ? `(${Nu})` : '') : `(${rLabel})` },
    base: { atom: baseAtom, rest: `(${Base})` },
    hx: { atom: r.act === 'acid' ? (r.id === 'h3po4' ? 'OPO₃H₂' : 'OSO₃H') : nuAtom },
  };
  if (ACT_ATOMS[r.act]){ virt.act = ACT_ATOMS[r.act][0]; virt.ax = ACT_ATOMS[r.act][1]; }
  // stereo sentence
  let stereo = '';
  if (pw === 'SN2') stereo = sn2Stereo(run, m, texts);
  else if (pw === 'SN1') stereo = p.stereo === 'racemic' ? S.racemic : S.sn1_none;
  else stereo = p.ez ? fill(S.ez, { ez: p.ez }) : p.ezNotCovered ? S.ez_unknown : S.ez_none;
  const template = prelude ? { ...TEMPLATES[pw], frames: [...PRELUDES[prelude], ...TEMPLATES[pw].frames] } : TEMPLATES[pw];
  return {
    OCL, mol: m, site, roles, flags, tokens, virt, template, texts,
    labels: act ? { lg: act.label } : {},
    vars: { Nu, NuAtom: nuAtom, Base, LG, LGion, X: virt.hx.atom, Acid: rLabel, class: CLS_TEXT[site.cls], cation, cation2, via: p.via || '', stereo, rank: p.rank || '' },
    ...SCREEN, ...screen,
  };
}
// Step 1 of a two-step sequence (TsCl/MsCl): the activation on its own; the C–O bond is kept
export function activationOptions(run, texts, screen = {}){
  const { OCL, res, r } = run, site = res.site;
  const [actA, axA] = ACT_ATOMS[r.act] || ACT_ATOMS.TsCl;
  return {
    OCL, mol: subMol(run), site, roles: { ca: site.ca, lg: site.lgAtom }, flags: {}, tokens: {},
    virt: { act: actA, ax: axA }, template: ACTIVATION, texts,
    vars: { Nu: '', LG: 'OH', class: CLS_TEXT[site.cls], stereo: '', rank: '' },
    ...SCREEN, ...screen,
  };
}
// the stereo sentence for SN2, with R/S from OpenChemLib on the product (never swapped by hand)
function sn2Stereo(run, sub, texts){
  const { OCL, res, r, p } = run, site = res.site, S = texts.stereo;
  if (site.stereo === 'undefined') return S.undefined;
  if (site.stereo === 'none') return S.none;
  if (site.stereo === 'cis/trans') return S.inversion_cistrans;
  try {
    const b = buildProduct(OCL, sub.getCompactCopy(), { replace: [{ atom: site.lgAtom, frag: r.nu }], del: site.lgAtoms.filter((a) => a !== site.lgAtom), invert: [site.ca] });
    if (b.mol.getIDCode() !== p.idcode) return '';
    const q = b.mol; q.ensureHelperArrays(OCL.Molecule.cHelperCIP);
    const c = q.getAtomCIPParity(b.map[site.ca]);
    const to = c === 1 ? 'R' : c === 2 ? 'S' : '';
    if (!to) return '';
    return fill(to === site.stereo ? S.inversion_same : S.inversion, { from: site.stereo, to });
  } catch { return ''; }
}
