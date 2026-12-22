// Mechanism templates: one per mechanism, as data (see docs/mechanisms-plan.md, Part B).
// A template only talks about roles, never about a particular compound, so the same frames work for
// every substrate the analyser accepts. mech-view.js draws them; reactions-ui.js fills in the roles
// for the product the student picked (no shift / hydride shift / methyl shift / ring expansion / allylic).
//
// Roles: ca (C bearing the LG), lg (LG atom), c (the C the Nu attacks / C⁺ that loses Hβ: Cα, the shifted
// C⁺, or the far allylic end), cb (Cβ), n (neighbour a group shifts from), g (shifting atom), ab/y (allyl
// middle/far end); virtual: nu, base, hb (removed β-H), gh (shifting H), hp/hx (acid H⁺ and counter-ion),
// act/ax (P or S of PBr₃/SOCl₂/TsCl and the Br/Cl it loses).
//
// Frame fields
//   text     key into data/mech-text.json → frames, or { flag: key, …, else: key } (first true flag wins)
//   if / unless   only include the frame when this flag is (not) set
//   when     { flag: { …fields } }  merged into the frame when the flag is set
//   proton   true → a proton-transfer step; "Skip proton transfers" hides it ("neglect proton transfer steps")
//   show     virtual roles drawn in this frame (added to the template's `show`); hide: roles not drawn
//            (preludes hide the main template's nu/base/gh: they belong to step 2)
//   bonds    { 'r1-r2': 'solid' (as drawn) | 'single' | 'double' | 'partial' | 'pdouble' (π half-formed) | 'none' }
//   charges  { role: '−' | '+' | '@token' }   formal charges ('' = none; tokens depend on the reagent)
//   deltas   { role: 'δ+' | 'δ−' }             partial charges (rule-based: electronegativity)
//   labels   { role: text, nuRest: text }       label overrides (e.g. OH → OH₂ after protonation)
//   lonePair role(s) whose lone pair is drawn as two dots
//   pOrbital role(s) drawn with an empty p orbital (carbocation)
//   orbitals [{ k, … }]  textbook orbital pictures (Orbitals layer); captions in mech-text.json → orbitals
//            { k: 'sigmaStar', bond: 'ca-lg' }   empty σ*: big lobe behind C, small one beyond the LG
//            { k: 'sigma', bond: 'cb-hb', cap }  a filled σ bond that donates (C–H next to C⁺ / anti to the LG)
//            { k: 'p', at, along?, faces?, cap? } a p orbital (along: lobes point at that role; faces: Nu can
//                                                come in at either lobe → racemic)
//            { k: 'hyper', at }                  empty p plus a neighbouring C–H σ lined up with it
//            { k: 'piForm' | 'pi', a, b }        side-by-side p orbitals overlapping (forming) / the π bond
//   Electron density (glow, bond clouds, dipoles) is not template data: density.js works it out from the
//   drawn atoms, bonds, charges and δ labels of each frame.
//   arrows   [[from, to]]: from = 'nu' | 'base' | 'lp:role' (a lone pair) or a bond 'r1-r2'; to = atom or bond
//   pull     0..1   pull line along the template's `pull` pair (1 = it has become the bond, line hidden)
//   move     true → the shifting group travels along its arc in this frame; moved: true → it has arrived
//   resonance { …fields }  draw a second structure (↔) with these fields changed
//   hill     0..1 or a stop: start, up1, ts1, cation, shiftTs, cation2, up2, ts2, end
//   meter    0..4 or '@c0' / '@c1' (cation stability before / after a shift, from the cation score)
//   ts       true → ‡ brackets
//   quiz     { kind: 'tap', role (or [roles], any is right), q, hide?, if? ('flag' or '!flag') } | { kind: 'yesno', answer: flag, taken?: flag, q, if? }
//   result   true → the dialog shows the product card after the text

// ---------- SN2 ----------
const SN2 = {
  humps: 1, show: ['nu'], pull: ['nu', 'ca'],
  frames: [
    { text: { activated: 'sn2_meet_act', else: 'sn2_meet' },
      bonds: { 'ca-lg': 'solid', 'nu-ca': 'none' }, orbitals: [{ k: 'sigmaStar', bond: 'ca-lg' }], 
      charges: { nu: '@nu' }, deltas: { ca: 'δ+', lg: 'δ−' },
      lonePair: 'nu',
      arrows: [], pull: 0.15, hill: 0, meter: 3,
      quiz: { kind: 'tap', role: 'ca', q: 'attack' } },
    { text: 'sn2_attack',
      bonds: { 'ca-lg': 'solid', 'nu-ca': 'none' }, orbitals: [{ k: 'sigmaStar', bond: 'ca-lg' }], 
      charges: { nu: '@nu' }, deltas: { ca: 'δ+', lg: 'δ−' },
      lonePair: 'nu',
      arrows: [['nu', 'ca'], ['ca-lg', 'lg']], pull: 0.55, hill: 0.25, meter: 2 },
    { text: 'sn2_ts',
      bonds: { 'ca-lg': 'partial', 'nu-ca': 'partial' }, orbitals: [{ k: 'p', at: 'ca', along: 'nu', cap: 'pShared' }],
      deltas: { nu: 'δ−', lg: 'δ−', ca: 'δ+' },
     
      arrows: [], pull: 0.85, hill: 0.5, meter: 0, ts: true },
    { text: 'sn2_product',
      bonds: { 'ca-lg': 'none', 'nu-ca': 'solid' },
      charges: { lg: '@lgFree' },
      lonePair: 'lg',
      arrows: [], pull: 1, hill: 1, meter: 3 },
    { text: 'sn2_result',
      bonds: { 'ca-lg': 'none', 'nu-ca': 'solid' },
      charges: { lg: '@lgFree' },
      lonePair: 'lg',
      arrows: [], pull: 1, hill: 1, meter: 3, result: true },
  ],
};

// ---------- the carbocation half (SN1 and E1 share it) ----------
// After the shift (moved: true) the group sits on Cα: only the keys this case has are used.
const SHIFTED = { 'ca-lg': 'none', 'n-gh': 'none', 'ca-gh': 'solid', 'n-g': 'none', 'ca-g': 'solid' };
const FAR_FORM = { allylicFar: { bonds: { 'ca-ab': 'double', 'ab-y': 'single' } } };
const IONISE = [
  { text: { activated: 'cat_meet_act', else: 'cat_meet' },
    bonds: { 'ca-lg': 'solid', 'n-gh': 'solid' }, deltas: { ca: 'δ+', lg: 'δ−' },
    hill: 'start', meter: 3 },
  { text: 'cat_ionise',
    bonds: { 'ca-lg': 'solid', 'n-gh': 'solid' }, deltas: { ca: 'δ+', lg: 'δ−' },
    arrows: [['ca-lg', 'lg']], hill: 'up1', meter: 2 },
  { text: 'cat_ts1',
    bonds: { 'ca-lg': 'partial', 'n-gh': 'solid' }, deltas: { ca: 'δ+', lg: 'δ−' },
    hill: 'ts1', meter: 0, ts: true },
  { text: 'cat_cation',
    bonds: { 'ca-lg': 'none', 'n-gh': 'solid' }, show: ['gh'],
    charges: { ca: '+', lg: '@lgFree' }, orbitals: [{ k: 'hyper', at: 'ca' }],
    hill: 'cation', meter: '@c0',
    quiz: { kind: 'yesno', answer: 'canShift', taken: 'shift', q: 'shift', if: '!allylic' } },
  // allylic: one frame with both resonance forms
  { if: 'allylic', text: 'allyl_resonance',
    bonds: { 'ca-lg': 'none' }, charges: { ca: '+', lg: '@lgFree' }, pOrbital: 'ca',
    resonance: { bonds: { 'ca-lg': 'none', 'ca-ab': 'double', 'ab-y': 'single' }, charges: { ca: '', y: '+', lg: '' }, pOrbital: 'y' },
    hill: 'cation', meter: '@c0' },
  // the 1,2-shift, inserted only when the chosen product came from a shifted cation
  { if: 'shift', text: { shiftH: 'shift_h', shiftRing: 'shift_ring', else: 'shift_alkyl' },
    bonds: { 'ca-lg': 'none', 'n-gh': 'solid' }, show: ['gh'],
    charges: { ca: '+', lg: '@lgFree' }, pOrbital: 'ca',
    orbitals: [{ k: 'sigma', bond: 'n-gh', cap: 'sigmaShift' }, { k: 'sigma', bond: 'n-g', cap: 'sigmaShift' }],
    arrows: [['n-gh', 'ca'], ['n-g', 'ca']], hill: 'shiftTs', meter: '@c0' },
  { if: 'shift', text: { shiftH: 'shift_h_done', shiftRing: 'shift_ring_done', else: 'shift_alkyl_done' },
    move: true, bonds: SHIFTED, show: ['gh'],
    charges: { c: '+', lg: '@lgFree' }, pOrbital: 'c',
    hill: 'cation2', meter: '@c1' },
];

// ---------- SN1 ----------
const SN1 = {
  humps: 2, show: ['gh'], pull: ['nu', 'c'],
  frames: [
    ...IONISE,
    { text: { nuNeutral: 'sn1_meet_nu', else: 'sn1_meet_ion' }, moved: true, bonds: { ...SHIFTED, 'nu-c': 'none' }, show: ['nu'],
      // allylic: the + is shared, so either end is a right answer
      when: { ...FAR_FORM, allylic: { quiz: { kind: 'tap', role: ['ca', 'y'], q: 'attack_allyl', hide: ['nu'] } } },
      charges: { c: '+', nu: '@nu', lg: '@lgFree' }, lonePair: 'nu', orbitals: [{ k: 'p', at: 'c', faces: true }],
      pull: 0.3, hill: 'cation2', meter: '@c1',
      quiz: { kind: 'tap', role: 'c', q: 'attack_cation', hide: ['nu'] } },
    { text: 'sn1_attack', moved: true, bonds: { ...SHIFTED, 'nu-c': 'none' }, show: ['nu'], when: FAR_FORM,
      charges: { c: '+', nu: '@nu', lg: '@lgFree' }, lonePair: 'nu', pOrbital: 'c',
      arrows: [['nu', 'c']], pull: 0.6, hill: 'up2', meter: '@c1' },
    { text: 'sn1_ts2', moved: true, bonds: { ...SHIFTED, 'nu-c': 'partial' }, show: ['nu'], when: FAR_FORM,
      deltas: { c: 'δ+', nu: '@nuDelta' }, charges: { lg: '@lgFree' },
      pull: 0.9, hill: 'ts2', meter: 0, ts: true },
    { text: { nuNeutral: 'sn1_oxonium', else: 'sn1_product' }, moved: true, bonds: { ...SHIFTED, 'nu-c': 'solid' }, show: ['nu'], when: { ...FAR_FORM, nuNeutral: { labels: { nuRest: '@nuRestOx' } } },
      charges: { nu: '@nuAfter', lg: '@lgFree' }, pull: 1, hill: 'end', meter: 3 },
    { if: 'nuNeutral', proton: true, text: 'sn1_deprotonate', moved: true, bonds: { ...SHIFTED, 'nu-c': 'solid' }, show: ['nu'], when: FAR_FORM,
      labels: { nuRest: '@nuRestR' }, charges: { lg: '@lgFree' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'sn1_result', moved: true, bonds: { ...SHIFTED, 'nu-c': 'solid' }, show: ['nu'], when: { ...FAR_FORM, nuNeutral: { labels: { nuRest: '@nuRestR' } } },
      charges: { lg: '@lgFree' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// ---------- E1 ----------
const E1 = {
  humps: 2, show: ['gh'], pull: ['base', 'hb'],
  frames: [
    ...IONISE,
    { text: 'e1_base', moved: true, bonds: { ...SHIFTED, 'cb-hb': 'solid' }, show: ['base', 'hb'],
      charges: { c: '+', base: '@base', lg: '@lgFree' }, lonePair: 'base', pOrbital: 'c', orbitals: [{ k: 'sigma', bond: 'cb-hb', cap: 'sigmaCH' }],
      pull: 0.3, hill: 'cation2', meter: '@c1',
      quiz: { kind: 'tap', role: 'cb', q: 'beta_e1', hide: ['hb', 'base'], if: 'major' } },
    { text: 'e1_arrows', moved: true, bonds: { ...SHIFTED, 'cb-hb': 'solid' }, show: ['base', 'hb'],
      charges: { c: '+', base: '@base', lg: '@lgFree' }, lonePair: 'base', pOrbital: 'c', orbitals: [{ k: 'sigma', bond: 'cb-hb', cap: 'sigmaCH' }],
      arrows: [['base', 'hb'], ['cb-hb', 'c-cb']], pull: 0.6, hill: 'up2', meter: '@c1' },
    { text: 'e1_ts2', moved: true, bonds: { ...SHIFTED, 'cb-hb': 'partial', 'base-hb': 'partial', 'c-cb': 'pdouble' }, show: ['base', 'hb'], orbitals: [{ k: 'piForm', a: 'c', b: 'cb' }],
      deltas: { c: 'δ+' }, charges: { lg: '@lgFree' }, pull: 0.9, hill: 'ts2', meter: 0, ts: true },
    { text: 'e1_product', moved: true, bonds: { ...SHIFTED, 'cb-hb': 'none', 'base-hb': 'solid', 'c-cb': 'double' }, show: ['base', 'hb'], orbitals: [{ k: 'pi', a: 'c', b: 'cb' }],
      charges: { base: '@baseH', lg: '@lgFree' }, labels: { baseRest: '@baseRestH' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'e1_result', moved: true, bonds: { ...SHIFTED, 'cb-hb': 'none', 'base-hb': 'solid', 'c-cb': 'double' }, show: ['base', 'hb'],
      charges: { base: '@baseH', lg: '@lgFree' }, labels: { baseRest: '@baseRestH' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// ---------- E2 ----------
const E2 = {
  humps: 1, show: ['base'], pull: ['base', 'hb'],
  frames: [
    { text: 'e2_meet', bonds: { 'ca-lg': 'solid' },
      charges: { base: '@base' }, deltas: { ca: 'δ+', lg: 'δ−' }, lonePair: 'base',
      hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'cb', q: 'beta_e2', if: 'major' } },
    { text: 'e2_anti', bonds: { 'ca-lg': 'solid', 'cb-hb': 'solid' }, show: ['hb'], orbitals: [{ k: 'sigma', bond: 'cb-hb', cap: 'antiCH' }, { k: 'sigmaStar', bond: 'ca-lg' }],
      charges: { base: '@base' }, deltas: { ca: 'δ+', lg: 'δ−' }, lonePair: 'base',
      pull: 0.2, hill: 'start', meter: 3 },
    { text: 'e2_arrows', bonds: { 'ca-lg': 'solid', 'cb-hb': 'solid' }, show: ['hb'], orbitals: [{ k: 'sigma', bond: 'cb-hb', cap: 'antiCH' }, { k: 'sigmaStar', bond: 'ca-lg' }],
      charges: { base: '@base' }, deltas: { ca: 'δ+', lg: 'δ−' }, lonePair: 'base',
      arrows: [['base', 'hb'], ['cb-hb', 'ca-cb'], ['ca-lg', 'lg']], pull: 0.55, hill: 'up1', meter: 2 },
    { text: 'e2_ts', bonds: { 'ca-lg': 'partial', 'cb-hb': 'partial', 'base-hb': 'partial', 'ca-cb': 'pdouble' }, show: ['hb'], orbitals: [{ k: 'piForm', a: 'ca', b: 'cb' }],
      deltas: { base: 'δ−', lg: 'δ−' },
      pull: 0.85, hill: 'ts1', meter: 0, ts: true },
    { text: 'e2_product', bonds: { 'ca-lg': 'none', 'cb-hb': 'none', 'base-hb': 'solid', 'ca-cb': 'double' }, show: ['hb'], orbitals: [{ k: 'pi', a: 'ca', b: 'cb' }],
      charges: { base: '@baseH', lg: '@lgFree' }, labels: { baseRest: '@baseRestH' }, lonePair: 'lg',
      pull: 1, hill: 'end', meter: 3 },
    { text: { hofmann: 'e2_result_hofmann', else: 'e2_result' }, bonds: { 'ca-lg': 'none', 'cb-hb': 'none', 'base-hb': 'solid', 'ca-cb': 'double' }, show: ['hb'],
      charges: { base: '@baseH', lg: '@lgFree' }, labels: { baseRest: '@baseRestH' },
      pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

export const TEMPLATES = { SN2, SN1, E1, E2 };

// ---------- alcohol activation preludes (played before the main template, or alone for TsCl) ----------
// They run on the alcohol drawing; the lg role is the OH oxygen. The main template then draws the
// activated leaving group with the label/charges reactions-ui.js puts in `labels` / `tokens`.
const OH = { lg: 'OH' };
export const PRELUDES = {
  // HX or H₂SO₄/H₃PO₄: the OH takes a proton → OH₂⁺, and water is the leaving group
  protonate: [
    { proton: true, text: 'pro_meet', show: ['hp', 'hx'], labels: OH, bonds: { 'hp-hx': 'solid' },
      charges: { lg: '' }, deltas: { hp: 'δ+' }, lonePair: 'lg',
      hill: 'start', meter: 3 },
    { proton: true, text: 'pro_attack', show: ['hp', 'hx'], labels: OH, bonds: { 'hp-hx': 'solid' },
      charges: { lg: '' }, lonePair: 'lg',
      arrows: [['lp:lg', 'hp'], ['hp-hx', 'hx']], hill: 'start', meter: 3 },
    { proton: true, text: 'pro_done', show: ['hx'], labels: { lg: 'OH₂' }, bonds: {},
      charges: { lg: '+', hx: '−' }, deltas: { ca: 'δ+' },
      hill: 'start', meter: 2 },
  ],
  // PBr₃: O attacks P, Br⁻ leaves; the O–PBr₂ group (still carrying its H) is now the leaving group
  pbr3: [
    { text: 'pbr3_attack', show: ['act', 'ax'], labels: OH, bonds: { 'act-ax': 'solid' },
      charges: { lg: '' }, deltas: { act: 'δ+' }, lonePair: 'lg',
      arrows: [['lp:lg', 'act'], ['act-ax', 'ax']], hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'lg', q: 'activate_o' } },
    { text: 'pbr3_done', show: ['act', 'ax'], labels: OH, bonds: { 'lg-act': 'solid' },
      charges: { lg: '+', ax: '−' }, deltas: { ca: 'δ+' },
      hill: 'start', meter: 2 },
  ],
  // SOCl₂ + pyridine: O attacks S, Cl⁻ leaves, pyridine takes the H → alkyl chlorosulfite
  socl2: [
    { text: 'socl2_attack', show: ['act', 'ax'], labels: OH, bonds: { 'act-ax': 'solid' },
      charges: { lg: '' }, deltas: { act: 'δ+' }, lonePair: 'lg',
      arrows: [['lp:lg', 'act'], ['act-ax', 'ax']], hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'lg', q: 'activate_o' } },
    { text: 'socl2_done', show: ['act', 'ax'], labels: OH, bonds: { 'lg-act': 'solid' },
      charges: { lg: '+', ax: '−' }, hill: 'start', meter: 2 },
    { proton: true, text: 'socl2_deprot', show: ['act', 'ax'], labels: { lg: 'O' }, bonds: { 'lg-act': 'solid' },
      charges: { lg: '', ax: '−' }, deltas: { ca: 'δ+' }, hill: 'start', meter: 3 },
  ],
  // TsCl/MsCl + pyridine: same pattern at S; the C–O bond is never touched (retention)
  tscl: [
    { text: 'tscl_attack', show: ['act', 'ax'], labels: OH, bonds: { 'act-ax': 'solid' },
      charges: { lg: '' }, deltas: { act: 'δ+' }, lonePair: 'lg',
      arrows: [['lp:lg', 'act'], ['act-ax', 'ax']], hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'lg', q: 'activate_o' } },
    { text: 'tscl_done', show: ['act', 'ax'], labels: OH, bonds: { 'lg-act': 'solid' },
      charges: { lg: '+', ax: '−' }, hill: 'up1', meter: 2 },
    { proton: true, text: 'tscl_deprot', show: ['act', 'ax'], labels: { lg: 'O' }, bonds: { 'lg-act': 'solid' },
      charges: { lg: '', ax: '−' }, hill: 'end', meter: 3 },
    { text: 'tscl_result', show: ['act'], labels: { lg: 'O' }, bonds: { 'lg-act': 'solid' },
      charges: { lg: '' }, hill: 'end', meter: 3, result: true },
  ],
};
// TsCl on its own (step 1 of a two-step sequence) is shown as a one-hump "template"
for (const fs of Object.values(PRELUDES)) for (const f of fs) f.hide = [...(f.hide || []), 'gh', 'nu', 'base'];
export const ACTIVATION = { humps: 1, frames: PRELUDES.tscl };

// ---------- Ch 8/10: additions to C=C, radical chains, epoxide opening (S4) ----------
// Roles: a, b = the two C=C carbons (a: where H⁺ / Br• / B / the bridging X ends up; b: the C⁺ or radical carbon,
// the carbon the nucleophile opens, or where B's H goes); ca = the main reacting carbon (b, or a when there is no b);
// c, n, g, gh = an optional 1,2-shift exactly as in SN1. Reagent atoms (virtual): e, ex, e2–e4, i1/i2 (initiator),
// w1/w2 (a second reagent molecule), nu. `place` puts them relative to the C=C (see mech-view.js).
// New frame fields: arrows [from, to, 'f'] = fishhook (one electron; from 'rad:role' starts at the dot),
// radical (role(s) with one dot), bridge (role bonded to a and b with a +), ts4 [4 roles] (four-centre TS),
// surface (a grey metal bar; value = its label), fragments { move: [virtual roles] } (the C=C cut, b's half moves).
// Quiz kind 'choice': { kind: 'choice', q, answer: option key } with the options in mech-text.json → quiz[q].options.

const PI = [{ k: 'pi', a: 'a', b: 'b' }];
const ADDED = { 'a-b': 'single', 'a-e': 'solid', 'e-ex': 'none' }; // H (or X) now on a; the C=C is single

// HX and H₃O⁺ (flag water): π takes H⁺ (Markovnikov), optional shift, Nu bonds to C⁺ (water: then loses H⁺)
const ADD_HX = {
  kind: 'add', humps: 2, show: ['gh'], pull: ['nu', 'c'],
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'a', 0, 2.25], nu: ['free', 'c', 1.45] },
  frames: [
    { text: { water: 'ahx_meet_h3o', else: 'ahx_meet' }, show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: '@exDelta' }, charges: { ex: '@exBound' },
      orbitals: PI, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'add_h', hide: ['e', 'ex'], if: '!tie' } },
    { text: 'ahx_attack', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: '@exDelta' }, charges: { ex: '@exBound' },
      arrows: [['a-b', 'e'], ['e-ex', 'ex']], hill: 'up1', meter: 2 },
    { text: 'ahx_ts1', show: ['e', 'ex'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'e-ex': 'partial' }, deltas: { b: 'δ+', ex: 'δ−' },
      hill: 'ts1', meter: 0, ts: true },
    { text: 'ahx_cation', show: ['e', 'ex', 'gh'], bonds: { ...ADDED, 'n-gh': 'solid' }, charges: { ca: '+', ex: '@exFree' }, orbitals: [{ k: 'hyper', at: 'ca' }],
      hill: 'cation', meter: '@c0',
      quiz: { kind: 'yesno', answer: 'canShift', taken: 'shift', q: 'shift' } },
    { if: 'shift', text: { shiftH: 'shift_h', shiftRing: 'shift_ring', else: 'shift_alkyl' }, show: ['e', 'gh'],
      bonds: { ...ADDED, 'n-gh': 'solid' }, charges: { ca: '+' }, pOrbital: 'ca',
      orbitals: [{ k: 'sigma', bond: 'n-gh', cap: 'sigmaShift' }, { k: 'sigma', bond: 'n-g', cap: 'sigmaShift' }],
      arrows: [['n-gh', 'ca'], ['n-g', 'ca']], hill: 'shiftTs', meter: '@c0' },
    { if: 'shift', text: { shiftH: 'shift_h_done', shiftRing: 'shift_ring_done', else: 'shift_alkyl_done' }, move: true, show: ['e', 'gh'],
      bonds: { ...ADDED, ...SHIFTED }, charges: { c: '+' }, pOrbital: 'c', hill: 'cation2', meter: '@c1' },
    { text: { water: 'ahx_meet_water', else: 'ahx_meet_x' }, moved: true, show: ['e', 'nu'], bonds: { ...ADDED, ...SHIFTED, 'nu-c': 'none' },
      charges: { c: '+', nu: '@nu' }, lonePair: 'nu', orbitals: [{ k: 'p', at: 'c', faces: true }], pull: 0.3, hill: 'cation2', meter: '@c1',
      quiz: { kind: 'tap', role: 'c', q: 'attack_cation', hide: ['nu'] } },
    { text: 'ahx_nu_attack', moved: true, show: ['e', 'nu'], bonds: { ...ADDED, ...SHIFTED, 'nu-c': 'none' },
      charges: { c: '+', nu: '@nu' }, lonePair: 'nu', pOrbital: 'c', arrows: [['nu', 'c']], pull: 0.6, hill: 'up2', meter: '@c1' },
    { text: { water: 'ahx_oxonium', else: 'ahx_product' }, moved: true, show: ['e', 'nu'], bonds: { ...ADDED, ...SHIFTED, 'nu-c': 'solid' },
      charges: { nu: '@nuAfter' }, when: { water: { labels: { nuRest: '@nuRestOx' } } }, pull: 1, hill: 'end', meter: 3 },
    { if: 'water', proton: true, text: 'sn1_deprotonate', moved: true, show: ['e', 'nu'], bonds: { ...ADDED, ...SHIFTED, 'nu-c': 'solid' },
      labels: { nuRest: '@nuRestR' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', moved: true, show: ['e', 'nu'], bonds: { ...ADDED, ...SHIFTED, 'nu-c': 'solid' },
      when: { water: { labels: { nuRest: '@nuRestR' } } }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// X₂ (and X₂/H₂O, flag water): bridged halonium ion, then X⁻ (or water) opens it from the back: anti
const HALONIUM = {
  kind: 'add', humps: 2, pull: ['nu', 'b'],
  place: { e: ['at', 'mid', 0, 1.0], ex: ['at', 'mid', 0, 2.15], nu: ['free', 'b', 1.35, 'down'] },
  frames: [
    { text: 'hal_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'hal_attack', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, lonePair: 'e',
      arrows: [['a-b', 'e'], ['lp:e', 'b'], ['e-ex', 'ex']], hill: 'up1', meter: 2 },
    { text: 'hal_ts1', show: ['e', 'ex'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'b-e': 'partial', 'e-ex': 'partial' }, deltas: { e: 'δ+', ex: 'δ−' },
      hill: 'ts1', meter: 0, ts: true },
    { text: 'hal_ion', show: ['e', 'ex'], bridge: 'e', bonds: { 'a-b': 'single' }, charges: { ex: '−' }, hill: 'cation', meter: 2 },
    { text: { water: 'hal_meet_water', else: 'hal_meet_x' }, show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'single', 'nu-b': 'none' }, deltas: { b: 'δ+' },
      charges: { nu: '@nu' }, lonePair: 'nu', pull: 0.3, hill: 'cation', meter: 2,
      quiz: { kind: 'choice', q: 'hal_face', answer: 'back', hide: ['nu'], if: '!water' },
      when: { water: { quiz: { kind: 'tap', role: 'b', q: 'water_carbon', hide: ['nu'], if: '!tie' } } } },
    { text: 'hal_open', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'single', 'nu-b': 'none' }, deltas: { b: 'δ+' },
      charges: { nu: '@nu' }, lonePair: 'nu', arrows: [['nu', 'b'], ['b-e', 'e']], pull: 0.6, hill: 'up2', meter: 2 },
    { text: 'hal_ts2', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'b-e': 'partial', 'nu-b': 'partial' }, deltas: { e: 'δ−', nu: '@nuDelta', b: 'δ+' },
      pull: 0.9, hill: 'ts2', meter: 0, ts: true },
    { text: { water: 'hal_oxonium', else: 'hal_product' }, show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' },
      charges: { nu: '@nuAfter' }, when: { water: { labels: { nuRest: '@nuRestOx' } } }, pull: 1, hill: 'end', meter: 3 },
    { if: 'water', proton: true, text: 'sn1_deprotonate', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' },
      labels: { nuRest: '@nuRestR' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' },
      when: { water: { labels: { nuRest: '@nuRestR' } } }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// HBr / ROOR: radical chain, anti-Markovnikov. Initiation RO–OR → 2 RO•; RO• + H–Br → ROH + Br•;
// propagation 1: Br• adds to a (the CH₂ end) → radical on b; propagation 2: b• + H–Br → product + Br•
const CHAIN = ['i1', 'i2', 'e'];
const HBR_RADICAL = {
  kind: 'add', humps: 2,
  place: { ex: ['at', 'a', 0, 1.15], e: ['at', 'a', 0, 2.25], i1: ['at', 'a', -1.15, 2.25], i2: ['at', 'a', -2.3, 2.25], w1: ['at', 'b', 0.2, -1.15], w2: ['at', 'b', 0.2, -2.25] },
  frames: [
    { text: 'hbr_init', show: ['i1', 'i2', 'e', 'ex'], bonds: { 'i1-i2': 'solid', 'e-ex': 'solid' },
      arrows: [['i1-i2', 'i1', 'f'], ['i1-i2', 'i2', 'f']], hill: 'start', meter: 3 },
    { text: 'hbr_ro', show: ['i1', 'i2', 'e', 'ex'], bonds: { 'e-ex': 'solid' }, radical: ['i1', 'i2'],
      arrows: [['rad:i1', 'i1-e', 'f'], ['e-ex', 'i1-e', 'f'], ['e-ex', 'ex', 'f']], hill: 'start', meter: 3 },
    { text: 'hbr_br', show: ['i1', 'i2', 'e', 'ex'], bonds: { 'i1-e': 'solid' }, radical: ['ex', 'i2'], orbitals: PI, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'br_end', if: '!tie' } },
    { text: 'hbr_add', show: ['ex'], hide: CHAIN, radical: ['ex'],
      arrows: [['rad:ex', 'a-ex', 'f'], ['a-b', 'a-ex', 'f'], ['a-b', 'b', 'f']], hill: 'up1', meter: 2 },
    { text: 'hbr_radical', show: ['ex'], bonds: { 'a-b': 'single', 'a-ex': 'solid' }, radical: ['b'], hill: 'cation', meter: '@c0' },
    { text: 'hbr_prop2', show: ['ex', 'w1', 'w2'], bonds: { 'a-b': 'single', 'a-ex': 'solid', 'w1-w2': 'solid' }, radical: ['b'],
      arrows: [['rad:b', 'b-w1', 'f'], ['w1-w2', 'b-w1', 'f'], ['w1-w2', 'w2', 'f']], hill: 'up2', meter: '@c0' },
    { text: 'hbr_chain', show: ['ex', 'w1', 'w2'], bonds: { 'a-b': 'single', 'a-ex': 'solid', 'b-w1': 'solid' }, radical: ['w2'], hill: 'end', meter: 3 },
    { text: 'add_result', show: ['ex', 'w1'], bonds: { 'a-b': 'single', 'a-ex': 'solid', 'b-w1': 'solid' }, hill: 'end', meter: 3, result: true },
  ],
};

// X₂ / light on an alkane: initiation X–X → 2 X•; X• takes the weakest C–H; R• + X–X → R–X + X• (chain)
const RADICAL_SUB = {
  kind: 'add', humps: 2,
  place: { e: ['free', 'a', 0.8], i1: ['beyond', 'e', 1.1, 'a'], i2: ['beyond', 'i1', 1.15, 'e'], w1: ['free', 'a', 1.25], w2: ['beyond', 'w1', 1.15, 'a'] },
  frames: [
    { text: 'rad_init', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid', 'i1-i2': 'solid' },
      arrows: [['i1-i2', 'i1', 'f'], ['i1-i2', 'i2', 'f']], hill: 'start', meter: 3 },
    { text: 'rad_x', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid' }, radical: ['i1', 'i2'], hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'which_h', hide: ['e'] } },
    { text: 'rad_abstract', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid' }, radical: ['i1', 'i2'],
      arrows: [['rad:i1', 'e-i1', 'f'], ['a-e', 'e-i1', 'f'], ['a-e', 'a', 'f']], hill: 'up1', meter: 2 },
    { text: 'rad_carbon', show: ['e', 'i1', 'i2'], bonds: { 'e-i1': 'solid' }, radical: ['a', 'i2'], hill: 'cation', meter: '@c0' },
    { text: 'rad_prop2', show: ['e', 'i1', 'w1', 'w2'], bonds: { 'e-i1': 'solid', 'w1-w2': 'solid' }, radical: ['a'],
      arrows: [['rad:a', 'a-w1', 'f'], ['w1-w2', 'a-w1', 'f'], ['w1-w2', 'w2', 'f']], hill: 'up2', meter: '@c0' },
    { text: 'rad_chain', show: ['e', 'i1', 'w1', 'w2'], bonds: { 'e-i1': 'solid', 'a-w1': 'solid' }, radical: ['w2'], hill: 'end', meter: 3 },
    { text: 'add_result', show: ['w1'], bonds: { 'a-w1': 'solid' }, hill: 'end', meter: 3, result: true },
  ],
};

// BH₃: four-centre TS (B to a, the less substituted C; H to b, same face) → organoborane (a real intermediate, the valley),
// then H₂O₂/HO⁻: HOO⁻ adds to B, the C on B moves to O as HO⁻ leaves (1,2-shift, retention), HO⁻/H₂O frees the alcohol.
// e = B (label BH₂), ex = the H that goes to b, e2 = the O that ends up on a, e3 = the OH that leaves with its bonding pair
const OX_ATOMS = ['e', 'ex', 'e2', 'e3'];
const HB_ORGANOBORANE = { 'a-b': 'single', 'a-e': 'solid', 'b-ex': 'solid' };
const HYDROBORATION = {
  kind: 'add', humps: 2,
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'b', 0, 1.1], e2: ['at', 'a', -0.95, 0.55], e3: ['at', 'e2', -0.9, 0.6] },
  frames: [
    { text: 'hb_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'boron_carbon', hide: ['e', 'ex'], if: '!tie' } },
    { text: 'hb_arrows', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' },
      arrows: [['a-b', 'e'], ['e-ex', 'b']], hill: 'up1', meter: 2 },
    { text: 'hb_ts', show: ['e', 'ex'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'b-ex': 'partial', 'e-ex': 'partial' }, ts4: ['a', 'e', 'ex', 'b'], deltas: { b: 'δ+', e: 'δ−' },
      hill: 'ts1', meter: 0, ts: true,
      quiz: { kind: 'choice', q: 'same_face', answer: 'same' } },
    // the intermediate: a stable organoborane (it can be isolated); B still has an empty p orbital
    { text: 'hb_borane', show: ['e', 'ex'], bonds: HB_ORGANOBORANE, pOrbital: 'e', hill: 'cation', meter: 3 },
    { text: 'hb_ox_meet', show: OX_ATOMS, bonds: { ...HB_ORGANOBORANE, 'e2-e3': 'solid' }, charges: { e2: '−' }, lonePair: 'e2', deltas: { e: 'δ+' }, pOrbital: 'e', hill: 'up2', meter: 2 },
    { text: 'hb_ox_attack', show: OX_ATOMS, bonds: { ...HB_ORGANOBORANE, 'e2-e3': 'solid' }, charges: { e2: '−' }, lonePair: 'e2', arrows: [['lp:e2', 'e']], hill: 'up2', meter: 2 },
    { text: 'hb_borate', show: OX_ATOMS, bonds: { ...HB_ORGANOBORANE, 'e-e2': 'solid', 'e2-e3': 'solid' }, charges: { e: '−' }, hill: 'up2', meter: 1 },
    { text: 'hb_ox_shift', show: OX_ATOMS, bonds: { ...HB_ORGANOBORANE, 'a-e': 'partial', 'a-e2': 'partial', 'e-e2': 'solid', 'e2-e3': 'partial' }, charges: { e: '−' }, deltas: { e3: 'δ−' },
      arrows: [['a-e', 'e2'], ['e2-e3', 'e3']], hill: 'ts2', meter: 0, ts: true,
      quiz: { kind: 'choice', q: 'ox_retention', answer: 'keep' } },
    { text: 'hb_borinate', show: OX_ATOMS, bonds: { ...HB_ORGANOBORANE, 'a-e': 'none', 'a-e2': 'solid', 'e-e2': 'solid', 'e2-e3': 'none' }, charges: { e3: '−' }, hill: 'end', meter: 3 },
    { text: 'hb_ox', show: ['e2', 'ex'], bonds: { 'a-b': 'single', 'a-e2': 'solid', 'b-ex': 'solid' }, labels: { e2: 'OH' }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e2', 'ex'], bonds: { 'a-b': 'single', 'a-e2': 'solid', 'b-ex': 'solid' }, labels: { e2: 'OH' }, hill: 'end', meter: 3, result: true },
  ],
};

// H₂ on a metal: H–H splits on the surface, the C=C lies on its less crowded face, both H's added from the metal side (syn)
const HYDROGENATION = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.0], ex: ['at', 'b', 0, 1.0] },
  frames: [
    { text: 'hyd_h2', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, surface: '@cat', orbitals: PI, hill: 'start', meter: 3 },
    { text: { faceSame: 'hyd_split_same', faceMix: 'hyd_split_mix', else: 'hyd_split' }, show: ['e', 'ex'], surface: '@cat', orbitals: PI, hill: 'up1', meter: 2,
      quiz: { kind: 'choice', q: 'metal_face', answer: 'less', if: '!faceSame' } },
    { text: 'hyd_deliver', show: ['e', 'ex'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'b-ex': 'partial' }, surface: '@cat', hill: 'ts1', meter: 1 },
    { text: 'hyd_product', show: ['e', 'ex'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'b-ex': 'solid' }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'b-ex': 'solid' }, hill: 'end', meter: 3, result: true },
  ],
};

// Peroxy acid: concerted "butterfly" transfer of one O, four arrows → epoxide (syn) + carboxylic acid
// e = the O that moves, ex = the other peroxide O, e2 = C(=O)R, e3 = its C=O oxygen, e4 = the O–H hydrogen
const PERACID_RING = { 'e-ex': 'solid', 'ex-e2': 'solid', 'e2-e3': 'double', 'e3-e4': 'partial', 'e4-e': 'solid' };
const ACID_AFTER = { 'a-b': 'single', 'a-e': 'solid', 'b-e': 'solid', 'ex-e2': 'double', 'e2-e3': 'single', 'e3-e4': 'solid' };
const EPOXIDATION = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'mid', 0, 1.1], ex: ['at', 'mid', -0.81, 1.69], e2: ['at', 'mid', -0.5, 2.64], e3: ['at', 'mid', 0.5, 2.64], e4: ['at', 'mid', 0.81, 1.69] },
  frames: [
    { text: 'epo_meet', show: ['e', 'ex', 'e2', 'e3', 'e4'], bonds: PERACID_RING, deltas: { e: 'δ+' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'epo_arrows', show: ['e', 'ex', 'e2', 'e3', 'e4'], bonds: PERACID_RING,
      arrows: [['a-b', 'e'], ['e-ex', 'ex-e2'], ['e2-e3', 'e3-e4'], ['e4-e', 'b-e']], hill: 'up1', meter: 2 },
    { text: 'epo_ts', show: ['e', 'ex', 'e2', 'e3', 'e4'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'b-e': 'partial', 'e-ex': 'partial', 'ex-e2': 'pdouble', 'e2-e3': 'pdouble', 'e3-e4': 'partial', 'e4-e': 'partial' },
      hill: 'ts1', meter: 0, ts: true },
    { text: 'epo_product', show: ['e', 'ex', 'e2', 'e3', 'e4'], bonds: ACID_AFTER, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'b-e': 'solid' }, hill: 'end', meter: 3, result: true },
  ],
};

// O₃ then DMS: one summary frame; the molozonide / ozonide are in the WHY pages, not drawn
const OZONOLYSIS = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.05], ex: ['at', 'b', 0, 1.05] },
  frames: [
    { text: 'ozo_meet', orbitals: PI, hill: 'start', meter: 3 },
    { text: { multi: 'ozo_cut_multi', else: 'ozo_cut' }, show: ['e', 'ex'], bonds: { 'a-b': 'none', 'a-e': 'double', 'b-ex': 'double' }, fragments: { move: ['ex'] }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex'], bonds: { 'a-b': 'none', 'a-e': 'double', 'b-ex': 'double' }, fragments: { move: ['ex'] }, hill: 'end', meter: 3, result: true },
  ],
};

// Epoxide + H₃O⁺ (flag acid: the ring O takes H⁺ first) or HO⁻: SN2 from the back at ca, the C–O bond breaks,
// lg = the ring O (it stays on the other carbon, b). Same arrows as the Q1 enzyme (an acid on O, a Nu at the back).
const EPOXIDE_OPENING = {
  humps: 1, show: ['nu'], pull: ['nu', 'ca'],
  frames: [
    { if: 'acid', proton: true, text: 'eo_protonate', show: ['hp', 'hx'], hide: ['nu'], bonds: { 'hp-hx': 'solid' }, charges: { hx: '+' }, lonePair: 'lg',
      arrows: [['lp:lg', 'hp'], ['hp-hx', 'hx']], hill: 'start', meter: 3 },
    { text: { acid: 'eo_meet_acid', else: 'eo_meet' }, bonds: { 'ca-lg': 'solid', 'nu-ca': 'none' }, orbitals: [{ k: 'sigmaStar', bond: 'ca-lg' }],
      charges: { nu: '@nu', lg: '@lgOn' }, labels: { lg: '@lgLabel' }, deltas: { ca: 'δ+' }, lonePair: 'nu', pull: 0.15, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'ca', q: 'epox_attack', hide: ['nu'], if: '!tie' } },
    { text: 'eo_attack', bonds: { 'ca-lg': 'solid', 'nu-ca': 'none' }, orbitals: [{ k: 'sigmaStar', bond: 'ca-lg' }],
      charges: { nu: '@nu', lg: '@lgOn' }, labels: { lg: '@lgLabel' }, deltas: { ca: 'δ+' }, lonePair: 'nu',
      arrows: [['nu', 'ca'], ['ca-lg', 'lg']], pull: 0.55, hill: 'up1', meter: 2 },
    { text: 'eo_ts', bonds: { 'ca-lg': 'partial', 'nu-ca': 'partial' }, labels: { lg: '@lgLabel' }, deltas: { nu: '@nuDelta', lg: 'δ−', ca: 'δ+' },
      pull: 0.85, hill: 'ts1', meter: 0, ts: true },
    { text: { acid: 'eo_open_acid', else: 'eo_open_base' }, bonds: { 'ca-lg': 'none', 'nu-ca': 'solid' }, labels: { lg: '@lgLabel', nuRest: '@nuRestOpen' },
      charges: { nu: '@nuAfter', lg: '@lgAfter' }, pull: 1, hill: 'end', meter: 3 },
    { proton: true, text: { acid: 'sn1_deprotonate', else: 'eo_protonate_o' }, bonds: { 'ca-lg': 'none', 'nu-ca': 'solid' }, labels: { lg: 'OH', nuRest: 'H' },
      pull: 1, hill: 'end', meter: 3 },
    { text: 'eo_result', bonds: { 'ca-lg': 'none', 'nu-ca': 'solid' }, labels: { lg: 'OH', nuRest: 'H' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// ---------- P2 Ch 8/10 reactions ----------
// OsO₄ (or cold MnO₄⁻, flag mn): concerted [3+2] onto one face → cyclic osmate/manganate ester → workup frees a cis diol.
// e / ex = the two O's that bond to a / b, e2 = the metal (Os or Mn, its other two =O's in the label).
const ESTER = { 'a-b': 'single', 'a-e': 'solid', 'b-ex': 'solid', 'e-e2': 'single', 'ex-e2': 'single' };
const DIOL = { 'a-b': 'single', 'a-e': 'solid', 'b-ex': 'solid', 'e-e2': 'none', 'ex-e2': 'none' };
const DIHYDROXYLATION = {
  kind: 'add', humps: 2,
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'b', 0, 1.1], e2: ['at', 'mid', 0, 2.05] },
  frames: [
    { text: { mn: 'dih_meet_mn', else: 'dih_meet' }, show: ['e', 'ex', 'e2'], bonds: { 'e-e2': 'double', 'ex-e2': 'double' }, charges: { e2: '@metalCharge' },
      deltas: { e: 'δ−', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'dih_arrows', show: ['e', 'ex', 'e2'], bonds: { 'e-e2': 'double', 'ex-e2': 'double' }, charges: { e2: '@metalCharge' },
      arrows: [['a-b', 'e'], ['e-e2', 'e2'], ['ex-e2', 'b']], hill: 'up1', meter: 2,
      quiz: { kind: 'choice', q: 'diol_face', answer: 'same' } },
    { text: 'dih_ts', show: ['e', 'ex', 'e2'], bonds: { 'a-b': 'pdouble', 'a-e': 'partial', 'b-ex': 'partial', 'e-e2': 'pdouble', 'ex-e2': 'pdouble' },
      charges: { e2: '@metalCharge' }, hill: 'ts1', meter: 0, ts: true },
    { text: { mn: 'dih_ester_mn', else: 'dih_ester' }, show: ['e', 'ex', 'e2'], bonds: ESTER, charges: { e2: '@metalCharge' }, hill: 'cation', meter: 3 },
    { text: { mn: 'dih_free_mn', else: 'dih_free' }, show: ['e', 'ex'], bonds: DIOL, labels: { e: 'OH', ex: 'OH' }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex'], bonds: DIOL, labels: { e: 'OH', ex: 'OH' }, hill: 'end', meter: 3, result: true },
  ],
};

// Hg(OAc)₂, H₂O then NaBH₄: bridged mercurinium ion (no shift), water opens it at b (the more substituted C, Markovnikov),
// proton transfer, then NaBH₄ swaps HgOAc for H. e = Hg (label HgOAc), ex = the acetate that leaves, nu = water.
const OXYMERCURATION = {
  kind: 'add', humps: 2, pull: ['nu', 'b'],
  place: { e: ['at', 'mid', 0, 1.0], ex: ['at', 'mid', 0, 2.15], nu: ['free', 'b', 1.35, 'down'] },
  frames: [
    { text: 'om_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'om_attack', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' },
      arrows: [['a-b', 'e'], ['e-ex', 'ex']], hill: 'up1', meter: 2 },
    { text: 'om_ion', show: ['e', 'ex'], bridge: 'e', bonds: { 'a-b': 'single' }, charges: { ex: '−' }, hill: 'cation', meter: 2,
      quiz: { kind: 'yesno', answer: 'never', q: 'om_shift' } },
    { text: 'om_water', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'single', 'nu-b': 'none' }, deltas: { b: 'δ+' }, lonePair: 'nu', pull: 0.3, hill: 'cation', meter: 2,
      quiz: { kind: 'tap', role: 'b', q: 'water_carbon', hide: ['nu'], if: '!tie' } },
    { text: 'om_open', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'single', 'nu-b': 'none' }, deltas: { b: 'δ+' }, lonePair: 'nu',
      arrows: [['nu', 'b'], ['b-e', 'e']], pull: 0.6, hill: 'up2', meter: 2 },
    { text: 'om_oxonium', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' }, charges: { nu: '+' }, labels: { nuRest: 'H₂' }, pull: 1, hill: 'end', meter: 3 },
    { proton: true, text: 'sn1_deprotonate', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' }, labels: { nuRest: 'H' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'om_demerc', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' }, labels: { e: 'H', nuRest: 'H' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'solid' }, labels: { e: 'H', nuRest: 'H' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};

// NBS: Br₂ kept low. Initiation Br–Br → 2 Br•; Br• takes the allylic H on a (b = the C=C carbon next to a, c = the far
// C=C carbon) → allylic radical, shared by a and c (resonance); it takes Br from Br₂ at d (= a, or c with flag far: the
// C=C moves to a=b). e = the allylic H, i1/i2 = the two Br•, w1/w2 = the next Br₂.
const MOVED = { 'a-b': 'double', 'b-c': 'single' };
const ALLYLIC = {
  kind: 'add', humps: 2,
  place: { e: ['free', 'a', 0.8], i1: ['beyond', 'e', 1.1, 'a'], i2: ['beyond', 'i1', 1.15, 'e'], w1: ['free', 'd', 1.25], w2: ['beyond', 'w1', 1.15, 'd'] },
  frames: [
    { text: 'nbs_init', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid', 'i1-i2': 'solid' },
      arrows: [['i1-i2', 'i1', 'f'], ['i1-i2', 'i2', 'f']], orbitals: [{ k: 'pi', a: 'b', b: 'c' }], hill: 'start', meter: 3 },
    { text: 'nbs_meet', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid' }, radical: ['i1', 'i2'], hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'allylic_h', hide: ['e'], if: '!tie' } },
    { text: 'nbs_abstract', show: ['e', 'i1', 'i2'], bonds: { 'a-e': 'solid' }, radical: ['i1', 'i2'],
      arrows: [['rad:i1', 'e-i1', 'f'], ['a-e', 'e-i1', 'f'], ['a-e', 'a', 'f']], hill: 'up1', meter: 2 },
    { text: 'nbs_radical', show: ['e', 'i1'], bonds: { 'e-i1': 'solid' }, radical: ['a'], hill: 'cation', meter: '@c0',
      resonance: { radical: ['c'], bonds: { 'e-i1': 'solid', ...MOVED } } },
    { text: { far: 'nbs_prop2_far', else: 'nbs_prop2' }, show: ['w1', 'w2'], bonds: { 'w1-w2': 'solid' }, radical: ['d'],
      when: { far: { bonds: { 'w1-w2': 'solid', ...MOVED } } },
      arrows: [['rad:d', 'd-w1', 'f'], ['w1-w2', 'd-w1', 'f'], ['w1-w2', 'w2', 'f']], hill: 'up2', meter: '@c0' },
    { text: 'nbs_chain', show: ['w1', 'w2'], bonds: { 'd-w1': 'solid' }, radical: ['w2'], when: { far: { bonds: { 'd-w1': 'solid', ...MOVED } } }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['w1'], bonds: { 'd-w1': 'solid' }, when: { far: { bonds: { 'd-w1': 'solid', ...MOVED } } }, hill: 'end', meter: 3, result: true },
  ],
};

// O₃ then H₂O₂, or hot KMnO₄ (flag mn): the cut as in ozonolysis, then each C–H on a cut carbon becomes C–OH.
// e / ex = the new C=O oxygens on a / b; e2 / e3 = the extra O on a / b (OH, or =O for CO₂). reactions-ui drops
// e2 / e3 from `show` when that carbon had no H.
const CUT = { 'a-b': 'none', 'a-e': 'double', 'b-ex': 'double' };
const OXIDATIVE = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.05], ex: ['at', 'b', 0, 1.05], e2: ['free', 'a', 1.0], e3: ['free', 'b', 1.0] },
  frames: [
    { text: { mn: 'oxc_meet_mn', else: 'ozo_meet' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: { mn: 'oxc_cut_mn', else: 'oxc_cut' }, show: ['e', 'ex'], bonds: CUT, fragments: { move: ['ex', 'e3'] }, hill: 'up1', meter: 2 },
    { text: { mn: 'oxc_acid_mn', else: 'oxc_acid' }, show: ['e', 'ex', 'e2', 'e3'], bonds: { ...CUT, 'a-e2': 'single', 'b-e3': 'single' },
      when: { co2B: { bonds: { ...CUT, 'a-e2': 'single', 'b-e3': 'double' } }, co2A: { bonds: { ...CUT, 'a-e2': 'double', 'b-e3': 'single' } } },
      fragments: { move: ['ex', 'e3'] }, hill: 'end', meter: 3,
      quiz: { kind: 'choice', q: 'aldehyde_end', answer: 'acid', if: 'anyH' } },
    { text: 'add_result', show: ['e', 'ex', 'e2', 'e3'], bonds: { ...CUT, 'a-e2': 'single', 'b-e3': 'single' },
      when: { co2B: { bonds: { ...CUT, 'a-e2': 'single', 'b-e3': 'double' } }, co2A: { bonds: { ...CUT, 'a-e2': 'double', 'b-e3': 'single' } } },
      fragments: { move: ['ex', 'e3'] }, hill: 'end', meter: 3, result: true },
  ],
};

// ---------- Ch 9 alkynes, Ch 11 dienes and Diels–Alder (pisystems.js) ----------
// a / b = the two C≡C carbons (the a–b bond starts as a triple bond). 'ptriple' = a triple bond losing one π bond.
// NaNH₂ on a terminal alkyne: NH₂⁻ (nu) takes the terminal H (e) off a: the acetylide (pKa 25 vs 35)
const ACETYLIDE = {
  kind: 'add', humps: 1, pull: ['nu', 'e'],
  place: { e: ['free', 'a', 0.8], nu: ['beyond', 'e', 1.25, 'a'] },
  frames: [
    { text: 'acet_meet', show: ['e', 'nu'], bonds: { 'a-e': 'solid' }, charges: { nu: '−' }, deltas: { e: 'δ+' }, lonePair: 'nu', hill: 'start', meter: 3,
      quiz: { kind: 'choice', q: 'acet_pka', answer: 'nh3' } },
    { text: 'acet_arrows', show: ['e', 'nu'], bonds: { 'a-e': 'solid' }, charges: { nu: '−' }, lonePair: 'nu', arrows: [['nu', 'e'], ['a-e', 'a']], pull: 0.5, hill: 'up1', meter: 2 },
    { text: 'acet_ts', show: ['e', 'nu'], bonds: { 'a-e': 'partial', 'nu-e': 'partial' }, deltas: { a: 'δ−', nu: 'δ−' }, pull: 0.8, hill: 'ts1', meter: 1, ts: true },
    { text: 'acet_done', show: ['e', 'nu'], bonds: { 'a-e': 'none', 'nu-e': 'solid' }, charges: { a: '−' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: { 'a-e': 'none', 'nu-e': 'solid' }, charges: { a: '−' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};
// HX on an alkyne, the course's way: one step, three molecules (H–X gives H⁺ to a, X⁻ from a second HX bonds to b),
// no vinyl cation. Flag two: the second equivalent does it again on the C=C left (i2 = the H on a, i1 = the X on b).
const YNE_HX_DONE = { 'a-b': 'double', 'a-e': 'solid', 'e-ex': 'none', 'nu-b': 'solid' };
const YNE_HX_TWO = { ...YNE_HX_DONE, 'a-b': 'single', 'a-i2': 'solid', 'b-i1': 'solid' };
const ALKYNE_HX = {
  kind: 'add', humps: 1, pull: ['nu', 'b'],
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'a', 0, 2.25], nu: ['free', 'b', 1.4, 'down'], i2: ['free', 'a', 1.0, 'down'], i1: ['free', 'b', 1.0] },
  frames: [
    { text: 'yhx_meet', show: ['e', 'ex', 'nu'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, charges: { nu: '−' }, lonePair: 'nu', orbitals: PI, pull: 0.2, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'add_h', hide: ['e', 'ex', 'nu'], if: '!tie' } },
    { text: 'yhx_arrows', show: ['e', 'ex', 'nu'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, charges: { nu: '−' }, lonePair: 'nu',
      arrows: [['a-b', 'e'], ['e-ex', 'ex'], ['nu', 'b']], pull: 0.5, hill: 'up1', meter: 2 },
    { text: 'yhx_ts', show: ['e', 'ex', 'nu'], bonds: { 'a-b': 'ptriple', 'a-e': 'partial', 'e-ex': 'partial', 'nu-b': 'partial' }, deltas: { ex: 'δ−', nu: 'δ−' },
      pull: 0.85, hill: 'ts1', meter: 1, ts: true },
    { text: 'yhx_vinyl', show: ['e', 'ex', 'nu'], bonds: YNE_HX_DONE, charges: { ex: '−' }, pull: 1, hill: 'end', meter: 3 },
    { if: 'two', text: 'yhx_second', show: ['e', 'nu', 'i1', 'i2'], bonds: YNE_HX_TWO, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: YNE_HX_DONE, when: { two: { show: ['i1', 'i2'], bonds: YNE_HX_TWO } }, hill: 'end', meter: 3, result: true },
  ],
};
// X₂ on an alkyne: bridged ion on the C≡C, X⁻ opens it from the back: trans. Flag two: a second X₂ gives the tetrahalide.
const YNE_X2_DONE = { 'a-b': 'double', 'a-e': 'solid', 'nu-b': 'solid' };
const YNE_X2_TWO = { ...YNE_X2_DONE, 'a-b': 'single', 'a-i1': 'solid', 'b-i2': 'solid' };
const ALKYNE_X2 = {
  kind: 'add', humps: 2, pull: ['nu', 'b'],
  place: { e: ['at', 'mid', 0, 1.0], ex: ['at', 'mid', 0, 2.15], nu: ['free', 'b', 1.35, 'down'], i1: ['free', 'a', 1.0, 'down'], i2: ['free', 'b', 1.0] },
  frames: [
    { text: 'yx2_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'hal_attack', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, lonePair: 'e',
      arrows: [['a-b', 'e'], ['lp:e', 'b'], ['e-ex', 'ex']], hill: 'up1', meter: 2 },
    { text: 'yx2_ion', show: ['e', 'ex'], bridge: 'e', bonds: { 'a-b': 'double' }, charges: { ex: '−' }, hill: 'cation', meter: 2 },
    { text: 'hal_meet_x', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'double', 'nu-b': 'none' }, deltas: { b: 'δ+' }, charges: { nu: '−' }, lonePair: 'nu', pull: 0.3, hill: 'cation', meter: 2,
      quiz: { kind: 'choice', q: 'hal_face', answer: 'back', hide: ['nu'] } },
    { text: 'hal_open', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'double', 'nu-b': 'none' }, deltas: { b: 'δ+' }, charges: { nu: '−' }, lonePair: 'nu',
      arrows: [['nu', 'b'], ['b-e', 'e']], pull: 0.6, hill: 'up2', meter: 2 },
    { text: 'yx2_trans', show: ['e', 'nu'], bonds: YNE_X2_DONE, pull: 1, hill: 'end', meter: 3 },
    { if: 'two', text: 'yx2_second', show: ['e', 'nu', 'i1', 'i2'], bonds: YNE_X2_TWO, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: YNE_X2_DONE, when: { two: { show: ['i1', 'i2'], bonds: YNE_X2_TWO } }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};
// H₂O, H₂SO₄, HgSO₄: Hg²⁺ bridges (e), water (nu) opens it at b (Markovnikov), −H⁺, Hg → H: the enol.
// Then the keto–enol flip in acid: the C=C takes H⁺ (i1, from H₃O⁺ = i2) on a, the O lets go of its H.
const ENOL = { 'a-b': 'double', 'a-e': 'solid', 'nu-b': 'solid' };
const KETO = { 'a-b': 'single', 'a-e': 'solid', 'nu-b': 'double', 'a-i1': 'solid', 'i1-i2': 'none' };
const ALKYNE_HYDRATION = {
  kind: 'add', humps: 2, pull: ['nu', 'b'],
  place: { e: ['at', 'mid', 0, 1.0], ex: ['at', 'mid', 0, 2.15], nu: ['free', 'b', 1.35, 'down'], i1: ['free', 'a', 1.0, 'down'], i2: ['beyond', 'i1', 1.15, 'a'] },
  frames: [
    { text: 'yhg_meet', show: ['e'], deltas: { e: 'δ+' }, charges: { e: '2+' }, orbitals: PI, hill: 'start', meter: 3 },
    { text: 'yhg_bridge', show: ['e'], bridge: 'e', bonds: { 'a-b': 'double' }, hill: 'cation', meter: 2 },
    { text: 'om_water', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'double', 'nu-b': 'none' }, deltas: { b: 'δ+' }, lonePair: 'nu', pull: 0.3, hill: 'cation', meter: 2,
      quiz: { kind: 'tap', role: 'b', q: 'water_carbon', hide: ['nu'], if: '!tie' } },
    { text: 'om_open', show: ['e', 'nu'], bridge: 'e', bonds: { 'a-b': 'double', 'nu-b': 'none' }, deltas: { b: 'δ+' }, lonePair: 'nu',
      arrows: [['nu', 'b'], ['b-e', 'e']], pull: 0.6, hill: 'up2', meter: 2 },
    { text: 'om_oxonium', show: ['e', 'nu'], bonds: ENOL, charges: { nu: '+' }, labels: { nuRest: 'H₂' }, pull: 1, hill: 'end', meter: 3 },
    { proton: true, text: 'yhg_enol', show: ['e', 'nu'], bonds: ENOL, labels: { e: 'H', nuRest: 'H' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'ke_acid1', show: ['e', 'nu', 'i1', 'i2'], bonds: { ...ENOL, 'i1-i2': 'solid' }, charges: { i2: '+' }, labels: { e: 'H', nuRest: 'H' }, lonePair: 'nu',
      arrows: [['lp:nu', 'nu-b'], ['a-b', 'i1'], ['i1-i2', 'i2']], pull: 1, hill: 'end', meter: 3 },
    { text: 'ke_acid2', show: ['e', 'nu', 'i1', 'i2'], bonds: KETO, charges: { nu: '+' }, labels: { e: 'H', nuRest: 'H' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'ke_acid3', show: ['e', 'nu', 'i1'], bonds: KETO, labels: { e: 'H', nuRest: '' }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu', 'i1'], bonds: KETO, labels: { e: 'H', nuRest: '' }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};
// Borane, then H₂O₂/HO⁻: B (e) to a (the less substituted C), H (ex) to b, one step (four-centre TS); B → OH: the enol;
// in base the enol's O–H goes first, then C takes H⁺ (i1) from water: the aldehyde (or ketone).
const YNE_BORANE = { 'a-b': 'double', 'a-e': 'solid', 'b-ex': 'solid' };
const YNE_CO = { 'a-b': 'single', 'a-e': 'double', 'b-ex': 'solid', 'b-i1': 'solid' };
const ALKYNE_HYDROBORATION = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'b', 0, 1.1], i1: ['free', 'b', 1.0, 'down'] },
  frames: [
    { text: 'yhb_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'boron_carbon', hide: ['e', 'ex'], if: '!tie' } },
    { text: 'hb_arrows', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, arrows: [['a-b', 'e'], ['e-ex', 'b']], hill: 'up1', meter: 2 },
    { text: 'hb_ts', show: ['e', 'ex'], bonds: { 'a-b': 'ptriple', 'a-e': 'partial', 'b-ex': 'partial', 'e-ex': 'partial' }, ts4: ['a', 'e', 'ex', 'b'], hill: 'ts1', meter: 0, ts: true },
    { text: 'yhb_borane', show: ['e', 'ex'], bonds: YNE_BORANE, hill: 'end', meter: 3 },
    { text: 'yhb_enol', show: ['e', 'ex'], bonds: YNE_BORANE, labels: { e: 'OH' }, hill: 'end', meter: 3 },
    { text: 'ke_base', show: ['e', 'ex', 'i1'], bonds: YNE_CO, labels: { e: 'O' }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex', 'i1'], bonds: YNE_CO, labels: { e: 'O' }, hill: 'end', meter: 3, result: true },
  ],
};
// H₂ on a metal: Lindlar stops at the cis alkene; Pd/C (flag full) adds a second H₂ (i1, i2): the alkane
const YNE_H2 = { 'a-b': 'double', 'a-e': 'solid', 'b-ex': 'solid' };
const YNE_H4 = { ...YNE_H2, 'a-b': 'single', 'a-i1': 'solid', 'b-i2': 'solid' };
const ALKYNE_H2 = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.0], ex: ['at', 'b', 0, 1.0], i1: ['at', 'a', 0, -1.0], i2: ['at', 'b', 0, -1.0] },
  frames: [
    { text: 'yh2_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, surface: '@cat', orbitals: PI, hill: 'start', meter: 3 },
    { text: 'yh2_deliver', show: ['e', 'ex'], bonds: { 'a-b': 'ptriple', 'a-e': 'partial', 'b-ex': 'partial' }, surface: '@cat', hill: 'ts1', meter: 1 },
    { text: { full: 'yh2_alkene_full', else: 'yh2_cis' }, show: ['e', 'ex'], bonds: YNE_H2, hill: 'end', meter: 3,
      quiz: { kind: 'choice', q: 'lindlar_stop', answer: 'poison', if: '!full' } },
    { if: 'full', text: 'yh2_second', show: ['e', 'ex', 'i1', 'i2'], bonds: YNE_H4, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex'], bonds: YNE_H2, when: { full: { show: ['i1', 'i2'], bonds: YNE_H4 } }, hill: 'end', meter: 3, result: true },
  ],
};
// Na (or Li) in NH₃(l): one electron (i1 = Na) → radical anion (− on b, • on a); NH₃ (w1) gives H⁺ (ex) to b;
// a second electron (i2) → vinyl anion on a, which settles trans; NH₃ (w2) gives H⁺ (e) to a. Fishhooks for single electrons.
const ALKYNE_NA = {
  kind: 'add', humps: 2,
  place: { ex: ['at', 'b', 0, -1.0], w1: ['at', 'b', 0, -2.1], e: ['at', 'a', 0, 1.0], w2: ['at', 'a', 0, 2.1], i1: ['at', 'b', 0.9, 1.3], i2: ['at', 'a', -0.9, -1.3] },
  frames: [
    { text: 'na_meet', show: ['i1'], radical: ['i1'], orbitals: PI, hill: 'start', meter: 3 },
    { text: 'na_e1', show: ['i1'], radical: ['i1'], arrows: [['rad:i1', 'b', 'f']], hill: 'up1', meter: 2 },
    { text: 'na_radanion', show: ['i1'], bonds: { 'a-b': 'double' }, radical: ['a'], charges: { b: '−', i1: '+' }, hill: 'cation', meter: 2 },
    { text: 'na_h1', show: ['ex', 'w1'], bonds: { 'a-b': 'double', 'ex-w1': 'solid' }, radical: ['a'], charges: { b: '−' }, lonePair: 'b',
      arrows: [['lp:b', 'ex'], ['ex-w1', 'w1']], hill: 'up2', meter: 2 },
    { text: 'na_vinylrad', show: ['ex', 'w1', 'i2'], bonds: { 'a-b': 'double', 'b-ex': 'solid' }, radical: ['a', 'i2'], charges: { w1: '−' },
      arrows: [['rad:i2', 'a', 'f']], hill: 'cation', meter: 2 },
    { text: 'na_anion', show: ['ex', 'i2'], bonds: { 'a-b': 'double', 'b-ex': 'solid' }, charges: { a: '−', i2: '+' }, hill: 'cation', meter: 2,
      quiz: { kind: 'choice', q: 'na_trans', answer: 'apart' } },
    { text: 'na_h2', show: ['ex', 'e', 'w2'], bonds: { 'a-b': 'double', 'b-ex': 'solid', 'e-w2': 'solid' }, charges: { a: '−' }, lonePair: 'a',
      arrows: [['lp:a', 'e'], ['e-w2', 'w2']], hill: 'up2', meter: 2 },
    { text: 'na_done', show: ['ex', 'e'], bonds: { 'a-b': 'double', 'b-ex': 'solid', 'a-e': 'solid' }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['ex', 'e'], bonds: { 'a-b': 'double', 'b-ex': 'solid', 'a-e': 'solid' }, hill: 'end', meter: 3, result: true },
  ],
};
// O₃ on an internal alkyne: the C≡C is cut and each carbon becomes COOH (e/ex = C=O oxygens, e2/e3 = the OH's)
const YNE_CUT = { 'a-b': 'none', 'a-e': 'double', 'b-ex': 'double', 'a-e2': 'single', 'b-e3': 'single' };
const ALKYNE_O3 = {
  kind: 'add', humps: 1,
  place: { e: ['at', 'a', 0, 1.05], ex: ['at', 'b', 0, 1.05], e2: ['free', 'a', 1.0, 'down'], e3: ['free', 'b', 1.0, 'down'] },
  frames: [
    { text: 'yoz_meet', orbitals: PI, hill: 'start', meter: 3 },
    { text: 'yoz_cut', show: ['e', 'ex', 'e2', 'e3'], bonds: YNE_CUT, fragments: { move: ['ex', 'e3'] }, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'ex', 'e2', 'e3'], bonds: YNE_CUT, fragments: { move: ['ex', 'e3'] }, hill: 'end', meter: 3, result: true },
  ],
};
// 2–3 NaNH₂ on a dihalide: E2 #1 (base nu takes H e from a; X x1 leaves b), E2 #2 (base w1 takes H ex from h2; X x2
// leaves c2), then (flag term) a third NH₂⁻ (i2) takes the terminal H (i1) off t, and (flag workup) water puts it back.
const E2ONE = { 'a-b': 'double', 'a-e': 'none', 'nu-e': 'solid', 'b-x1': 'none' };
const E2TWO = { ...E2ONE, 'a-b': 'triple', 'h2-ex': 'none', 'w1-ex': 'solid', 'c2-x2': 'none' };
const DOUBLE_ELIM = {
  kind: 'add', humps: 2, pull: ['nu', 'e'],
  place: { e: ['free', 'a', 0.8], nu: ['beyond', 'e', 1.2, 'a'], ex: ['free', 'h2', 0.8, 'down'], w1: ['beyond', 'ex', 1.2, 'h2'], i1: ['free', 't', 0.8], i2: ['beyond', 'i1', 1.2, 't'] },
  frames: [
    { text: 'de_meet', show: ['e', 'nu'], bonds: { 'a-e': 'solid' }, charges: { nu: '−' }, deltas: { b: 'δ+', x1: 'δ−' }, lonePair: 'nu', pull: 0.2, hill: 'start', meter: 3 },
    { text: 'de_e2a', show: ['e', 'nu'], bonds: { 'a-e': 'solid' }, charges: { nu: '−' }, lonePair: 'nu', arrows: [['nu', 'e'], ['a-e', 'a-b'], ['b-x1', 'x1']], pull: 0.6, hill: 'up1', meter: 2 },
    { text: 'de_vinyl', show: ['e', 'nu'], bonds: E2ONE, charges: { x1: '−' }, pull: 1, hill: 'cation', meter: 3 },
    { text: 'de_e2b', show: ['ex', 'w1'], bonds: { ...E2ONE, 'h2-ex': 'solid' }, charges: { w1: '−', x1: '−' }, lonePair: 'w1',
      arrows: [['lp:w1', 'ex'], ['h2-ex', 'a-b'], ['c2-x2', 'x2']], hill: 'up2', meter: 2 },
    { text: 'de_alkyne', show: ['ex', 'w1'], bonds: E2TWO, charges: { x1: '−', x2: '−' }, hill: 'end', meter: 3 },
    { if: 'term', text: 'de_third', show: ['i1', 'i2'], bonds: { ...E2TWO, 't-i1': 'solid' }, charges: { i2: '−' }, lonePair: 'i2',
      arrows: [['lp:i2', 'i1'], ['t-i1', 't']], hill: 'end', meter: 3 },
    { if: 'term', text: 'de_acetylide', show: ['i1', 'i2'], bonds: { ...E2TWO, 'i1-i2': 'solid' }, charges: { t: '−' }, hill: 'end', meter: 3 },
    { if: 'workup', text: 'de_water', show: ['i1'], bonds: { ...E2TWO, 't-i1': 'solid' }, hill: 'end', meter: 3 },
    { text: 'add_result', bonds: E2TWO, when: { workup: { show: ['i1'], bonds: { ...E2TWO, 't-i1': 'solid' } }, acetylide: { charges: { t: '−' } } }, hill: 'end', meter: 3, result: true },
  ],
};
// HX on a conjugated diene: H⁺ (e) to the end carbon a → allylic cation (+ on b, shared with y across m3);
// X⁻ (nu) bonds at d: b (1,2-addition) or y (flag far: 1,4, the C=C moves to b=m3)
const DI_CAT = { 'a-b': 'single', 'a-e': 'solid', 'e-ex': 'none' };
const DI_FAR = { 'b-m3': 'double', 'm3-y': 'single' };
const DIENE_HX = {
  kind: 'add', humps: 2, pull: ['nu', 'd'],
  place: { e: ['at', 'a', 0, 1.1], ex: ['at', 'a', 0, 2.25], nu: ['free', 'd', 1.4] },
  frames: [
    { text: 'dhx_meet', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, orbitals: PI, hill: 'start', meter: 3,
      quiz: { kind: 'tap', role: 'a', q: 'add_h', hide: ['e', 'ex'], if: '!tie' } },
    { text: 'dhx_arrows', show: ['e', 'ex'], bonds: { 'e-ex': 'solid' }, deltas: { e: 'δ+', ex: 'δ−' }, arrows: [['a-b', 'e'], ['e-ex', 'ex']], hill: 'up1', meter: 2 },
    { text: 'dhx_allyl', show: ['e', 'ex'], bonds: DI_CAT, charges: { b: '+', ex: '−' }, hill: 'cation', meter: 3,
      resonance: { bonds: { ...DI_CAT, ...DI_FAR }, charges: { b: '', y: '+', ex: '−' } } },
    { text: { far: 'dhx_far', else: 'dhx_near' }, show: ['e', 'nu'], bonds: DI_CAT, charges: { b: '+', nu: '−' }, lonePair: 'nu', arrows: [['nu', 'd']], pull: 0.5, hill: 'up2', meter: 2,
      when: { far: { bonds: { ...DI_CAT, ...DI_FAR }, charges: { b: '', y: '+', nu: '−' } } },
      quiz: { kind: 'choice', q: 'diene_temp', answer: 'depends' } },
    { text: { far: 'dhx_done_far', else: 'dhx_done_near' }, show: ['e', 'nu'], bonds: { ...DI_CAT, 'd-nu': 'solid' }, when: { far: { bonds: { ...DI_CAT, ...DI_FAR, 'd-nu': 'solid' } } }, pull: 1, hill: 'end', meter: 3 },
    { text: 'add_result', show: ['e', 'nu'], bonds: { ...DI_CAT, 'd-nu': 'solid' }, when: { far: { bonds: { ...DI_CAT, ...DI_FAR, 'd-nu': 'solid' } } }, pull: 1, hill: 'end', meter: 3, result: true },
  ],
};
// Diels–Alder: d1=d2–d3=d4 (s-cis) + f1=f2 (or f1≡f2, flag yne); one step, three arrows, a ring of six
const DA_TS = { 'd1-d2': 'pdouble', 'd2-d3': 'pdouble', 'd3-d4': 'pdouble', 'f1-f2': '@philePartial', 'd1-f1': 'partial', 'd4-f2': 'partial' };
const DA_DONE = { 'd1-d2': 'single', 'd2-d3': 'double', 'd3-d4': 'single', 'f1-f2': '@phileAfter', 'd1-f1': 'solid', 'd4-f2': 'solid' };
const DIELS_ALDER = {
  kind: 'add', humps: 1,
  place: {},
  frames: [
    { text: 'da_meet', orbitals: [{ k: 'pi', a: 'f1', b: 'f2' }], hill: 'start', meter: 3,
      quiz: { kind: 'choice', q: 'da_scis', answer: 'u' } },
    { text: 'da_arrows', arrows: [['d1-d2', 'd1-f1'], ['f1-f2', 'f2-d4'], ['d3-d4', 'd2-d3']], hill: 'up1', meter: 2 },
    { text: 'da_ts', bonds: DA_TS, hill: 'ts1', meter: 1, ts: true },
    { text: 'da_ring', bonds: DA_DONE, hill: 'end', meter: 3 },
    { if: 'endo', text: 'da_endo', bonds: DA_DONE, hill: 'end', meter: 3,
      quiz: { kind: 'choice', q: 'da_endo', answer: 'under' } },
    { text: 'add_result', bonds: DA_DONE, hill: 'end', meter: 3, result: true },
  ],
};

// template name in data/additions.json → viewer template (+ flags it sets)
export const ADD_TEMPLATES = {
  addHX: { t: ADD_HX }, hydration: { t: ADD_HX, flags: { water: true } },
  halonium: { t: HALONIUM }, halohydrin: { t: HALONIUM, flags: { water: true } },
  hbrRadical: { t: HBR_RADICAL }, radicalHalogenation: { t: RADICAL_SUB },
  hydroboration: { t: HYDROBORATION }, hydroborationBorane: { t: HYDROBORATION, flags: { boraneOnly: true } }, hydrogenation: { t: HYDROGENATION },
  epoxidation: { t: EPOXIDATION }, ozonolysis: { t: OZONOLYSIS }, epoxideOpening: { t: EPOXIDE_OPENING },
  dihydroxylation: { t: DIHYDROXYLATION }, dihydroxylationMn: { t: DIHYDROXYLATION, flags: { mn: true } },
  oxymercuration: { t: OXYMERCURATION }, allylic: { t: ALLYLIC },
  oxidativeCleavage: { t: OXIDATIVE }, oxidativeCleavageMn: { t: OXIDATIVE, flags: { mn: true } },
  acetylide: { t: ACETYLIDE }, alkyneHX: { t: ALKYNE_HX }, alkyneHX2: { t: ALKYNE_HX, flags: { two: true } },
  alkyneX2: { t: ALKYNE_X2 }, alkyneX2two: { t: ALKYNE_X2, flags: { two: true } },
  alkyneHydration: { t: ALKYNE_HYDRATION }, alkyneHydroboration: { t: ALKYNE_HYDROBORATION },
  lindlar: { t: ALKYNE_H2 }, alkyneHydrogenation: { t: ALKYNE_H2, flags: { full: true } }, dissolvingMetal: { t: ALKYNE_NA },
  alkyneOzonolysis: { t: ALKYNE_O3 }, doubleElim: { t: DOUBLE_ELIM }, dieneHX: { t: DIENE_HX }, dielsAlder: { t: DIELS_ALDER },
};
