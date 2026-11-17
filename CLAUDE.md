# Molecule Lab: notes for Claude Code

An organic chemistry homework tool for a student. Draw a molecule to get its IUPAC name, or type a name to get the structure, then explore it as a line drawing, a 3D model and chair conformations.
Live at https://fz6sgp5jhw-commits.github.io/molecule-lab/ (GitHub Pages serves `main` from the repo root).

**Accuracy matters more than speed.** The user is learning, and a wrong answer shown confidently is worse than "I can't do this one".

## Hard rules
- **Calculations come from code, never from guesses.** Formula, mass, stereo (R/S, E/Z), ring sizes, 3D shapes and energies come from OpenChemLib. Names come from PubChem, or from `namer.js` checked by OPSIN.
- **Never invent an answer.** If a service or rule set has no answer, say so plainly and explain why.
- **Report mistakes honestly, then fix the cause.** When a name, prediction or mechanism is wrong, fix how the app handles that whole class of case and add a test for it.
- **No build step.** The app is plain HTML plus ES modules. Libraries are shipped as local files: `openchemlib.js` (9.25.2), `resources.json`, `3Dmol-min.js` (2.5.5). Don't add npm runtime dependencies or a CDN.
- **Keep it working offline.** Every new file the page loads goes in `ASSETS` in `sw.js`. Bump `VERSION` in `sw.js` on every change, or installed phones keep the old copy.
- **Test in a headless browser before pushing.** Run `npm test` and add tests for every new feature.

## Files
| File | What it does |
|---|---|
| `index.html` | The whole UI: styles, markup and the main module script (editor, facts, 2D/3D views, naming flow, Chair tab UI) |
| `namer.js` | Built-in IUPAC 2013 namer. `nameMolecule(OCL, mol)` returns `{ name, steps, warnings }` or `{ error }` |
| `chair.js` | Chair conformations: `findChairRings`, `buildChairs` (both chairs, MMFF energies, axial/equatorial labels), `flipFrames` |
| `anti.js` | Anti-periplanar geometry: `antiConformers` (conformers with a β-H turned 180° to the LG, MMFF energies, cis/trans outcome), `dihedral`, `cis2D`. Used by open-chain E2 E/Z in `predict.js` |
| `newman.js`, `newman-ui.js` | Newman tab: `newmanBonds` (C–C single bonds outside rings, LG carbon in front, E2 bonds first), `buildNewman` (one MMFF conformer, staggered energies, possible E2 alkenes), `newmanAt(model, step)` (60° steps, anti H → E2 product), `stepFor`; UI draws SVG, turn buttons/tap, Show anti H, quiz |
| `name-check.js` | Multiple-choice checker (`parseOptions`, `checkOptions` with OPSIN passed in, `compare`) and `courseStyle` (isopropyl/isobutyl/sec-butyl, "3-heptene", re-alphabetised; shown only after OPSIN confirms) |
| `planner.js` | Reverse planner: `plan(OCL, A, B, data)` runs a fixed list of 1–3 step routes through `runSequence`; target = major product (exact ID code, or constitution if B has no stereo) → works, else minor / competing / other / stopped. Then `searchRoutes` (S5): forward breadth-first search, depth ≤ 4, major product only, `STEPS` per group (`groupsOf`: alkane, alcohol, halide, alkene, epoxide), memoised `predict`; returns all shortest routes + near misses; a racemic product matches the target or its mirror image. UI: *Plan: first → second* in ranking mode |
| `classify.js` | *Classify additions* (Q6–Q8 pick all that apply): `classify(OCL, text, data)` reads `SMILES >> reagent` lines, each cell from `predict()`'s `res.addition` (Markovnikov / anti-Markovnikov / stereospecific + `course` tag / intermediate / major product); bad lines give an error row |
| `worksheet.js`, `data/ch7-worksheet.json` | **Ch 7 Worksheet** app tab (`#worksheet`, `.ws-only`): guided Q1–Q13 (parts as separate problems, picker by `group`). Each step: think-first `ask`, `say` revealed by *Show me*, 📖 chips (`study` card ids, `terms` glossary → `study.open({card, term})`), one `do` action that drives the Lab (`viewerWin`, `rxWin`, `mechWin` carry `.ws-lab` and stay visible): `rx` (Predict via `reactions.runSteps`, optional `watch` opens that mechanism), `newman`/`chair` (load + view tab), `rank`, `plan`, `mol` (Molecule tab + floating *↑ Worksheet* button). `toSteps` fills each reagent's usual solvent, the same input the Node test uses. Every rx/rank/plan action has an `expect` from the key, checked by `tests/worksheet.test.mjs`. Desktop only so far (phone layout not designed yet) |
| `study.js`, `data/study.json` | Study sheet (📖 in the header, both tabs): quick cards SN2/SN1/E2/E1 + Ch 7 cards + Ch 8/10 cards (example `pw: 'Addition'` + `product`, checked against the engine's major product) + *Additions at a glance* (`summaryCard`, built from `additions.json` rows) + reagent types (from `mech-text.json`), glossary = `mech-text.json` terms + Ch 7 terms in `study.json`; search, Try it (`ml:try` → Reactions), Print. Examples are checked against Predict in `reactions.test.mjs` |
| `reactivity.js` | SN/E analyser: `analyse` (sites, roles, class, flags, β-H's, cation score), `cationPathways` (1,2-shifts, ring expansion, allylic), `alkenesFrom`, `buildProduct` (graph edits with stereo kept by OpenChemLib) |
| `reagents.js`, `data/reagents.json` | Reagent catalogue: name/alias and drawn-structure matching (counter-ions stripped), solvents, unknown-reagent guess |
| `predict.js`, `data/rules.json` | Decision table → lamps (SN1/SN2/E1/E2) + products (ring E2 filtered by the trans-diaxial rule via `ringAntiCheck` + `chair.js`), sequences (`runSequence`: each step on the chosen product of the last), SN1/SN2/E1 rate, alkene and radical (`rankRadicals`: drawn radical, or an alkane by its weakest C–H) ranking. Rule rows may carry `tags: course / disagree` |
| `addition.js`, `data/additions.json` | Ch 8 alkene additions: `predictAddition` (same result shape as `predict`, one `Addition` lamp, `res.addition` = intermediate/regio/stereo/stereospecific/tags from the row). Rows as data (first match wins, `course`/`disagree` tags). Flat builds: Markovnikov HX/H₃O⁺ via `cationPathways` on a protonated alkene (dummy Xe as `lgAtoms`), HBr/ROOR by radical score (new centres labelled racemic/mixture, no configuration), ozonolysis (graph edit + `getFragments()`). 3D builds (S2, via `faces.js`): X₂ and X₂/H₂O (halonium, anti; water at the higher cation score), BH₃ → H₂O₂/HO⁻ (syn, B to the C with fewer carbons), H₂/cat (syn), peracid (syn epoxide), epoxide + H₃O⁺/HO⁻ (`sub: epoxide`, SN2 back-side opening; acid → 3° C, base → less substituted C, else both). Product `stereo`: racemic / meso / achiral (cis/trans only) / single / relative / mixture; pathway `face` = { tier, ratio }. HO⁻ (`open` in the catalogue) reaches this engine only for an epoxide. Radical halogenation (S3, `sub: alkane`, `build: radicalSub`): Br₂/hν picks the weakest C–H (3° > 2° > 1°, top class major, two top positions competing), Cl₂/hν makes every position competing (no percentages); allylic/benzylic C–H → `allylic_needs_nbs`, a heteroatom → `radical_heteroatom`, no light → `radical_needs_light`. `bridgedAlkene` stops cation/halonium/radical additions to bridged bicyclics (`bridged_rearranges`) |
| `faces.js` | Faces of a C=C, named by topology (`faceRef`/`faceNormal`, so "+1" is the same face in every conformer); `conformers` (MMFF94s+, always generated from one canonical hand and mirrored back, with a guard that the 3D stereo is the drawn one); `probeFaces` (crowding 2 Å above each alkene C, Boltzmann-averaged) → tier 1 computed (ratio ≥ 1.4, all low conformers agree) / tier 2 course rule (`courseRuleGroup`: one allylic stereocentre with an exocyclic group, next to a C=C carbon with no H; tagged `course`) / tier 3 both faces; `carbonCrowd` (which carbon X⁻ opens from the back, when that changes the diastereomer); `place3d` (new atoms along ±normal, epoxide O over the bond, back-side O for epoxide opening), R/S then read from 3D. Constants + calibration notes in `additions.json` → `faces` |
| `pathway-grid.js`, `pathway-grid-ui.js` | "Which pathway wins?" grid on the Reactions tab: class × reagent type cells generated from `rules.json` with the same lookup `predict()` uses (never a second copy of the rules); table on a laptop, row picker on a phone; Try it |
| `reactions-ui.js` | Reactions window: reagent entry (type/chip/draw, unknown → estimated role), solvent + heat, Predict, decision path, lamps, result cards, Reactivity facts, site chips, ranking mode. Mounted from `index.html`; listens for the `ml:molecule` event; also switches the Molecule / Reactions app tabs (`.mol-only` / `.rx-only` cards) |
| `mech-view.js`, `mech-templates.js`, `data/mech-text.json` | Mechanism viewer (SVG frames on fixed atom positions, drawn in layers that each have a Show checkbox: bond density, atom glow, orbitals, skeleton, dipoles, labels, arrows; pull line, hill + ball, stability meter, RPG dialog with WHY pages and glossary); templates per mechanism as data (SN2, SN1, E1, E2 + alcohol activation preludes; optional frames by flag: shifts, allylic resonance, proton transfers; quiz points; `orbitals` per frame); all teaching text and orbital captions. Ch 8/10 (`ADD_TEMPLATES`, `kind: 'add'`): addHX/hydration, halonium/halohydrin, hbrRadical, radicalHalogenation, hydroboration, hydrogenation, epoxidation, ozonolysis, epoxideOpening, keyed by `template` in `additions.json`. Roles a/b = the C=C carbons; reagent atoms placed by the template's `place` relative to the freer side of a–b (never inside a ring); frame fields `radical`, `bridge`, `ts4`, `surface`, `fragments`, fishhook arrows `[from, to, 'f']` (from `rad:role`); quiz kind `choice`. `reactions-ui.js` `additionOptions` maps each product (`res.subMol` indices: `protonated`/`centre`/`brOn`/`attack`/`regio`) to roles |
| `density.js` | Rule-based electron density per frame (charges, lone pairs, electronegativity, stated δ, inductive/hyperconjugation one or two bonds out; bond fullness from the textbook bond-energy order). Qualitative levels only, never shown as numbers |
| `mech-place.js` | Collision avoidance: labels, captions, dipoles and arrow bends go where they don't cover bonds, atom symbols or other labels |
| `chem-text.js` | Wraps "Cl" in UI text in `<span class="chem">` (VT323), because Pixelify Sans draws l and I the same. OpenChemLib drawings' text is forced to VT323 in CSS |
| `sw.js` | Service worker: precaches the app; PubChem and OPSIN are network-only |
| `manifest.webmanifest`, `icons/` | Installable app (display: standalone) |
| `fonts/` | Local Press Start 2P, Pixelify Sans, VT323 |
| `tests/` | `namer.test.mjs` (Node, 193 cases), `app.test.mjs` and `chair-ui.test.mjs` (Playwright, with fake PubChem/OPSIN responses), `chair.test.mjs` (energy report), `reactions.test.mjs` (Node, table-driven from `seed-cases.json`), `mech-logic.test.mjs` (Node: density rules, placement, orbital data), `reactions-ui.test.mjs` (Playwright: SN2 walkthrough with density/orbital/layer checks, then SN1 (W3d), W4 ring expansion with the quiz, E2, E1 with acid, PBr₃, SOCl₂, TsCl, a drawn reagent; every frame is checked for overlapping labels with `overlaps.js`; `SHOTS=1` refreshes `docs/screens/`), `study-ui.test.mjs` (Playwright: open, search, Try it, 390 px), `names-ui.test.mjs` (Playwright, fake OPSIN: course-style line, four pasted choices), `newman-ui.test.mjs` (Playwright: 2-bromobutane turns, anti highlight, E/Z text, quiz, 390 px), `sequence-ui.test.mjs` (Playwright: typed sequence, chain strip, Watch all steps, minor pick, stop; the grid at desktop and 390 px), `worksheet.test.mjs` (Node: every worksheet action's expected answer against the engine, card/term ids), `worksheet-ui.test.mjs` (Playwright, desktop: Show me, Predict + E1 viewer, Newman, ranking, Study chip, Molecule tab and back, place remembered), `s5-ui.test.mjs` (Playwright: forward-search planner Q11, Classify table, Ch 8/10 Study cards + Try it, 390 px), `mech-add-ui.test.mjs` (Playwright: every Ch 8/10 template walked once with the overlap check, a tap quiz and a choice quiz, 390 px), `addition-ui.test.mjs` (Playwright: 1-methylcyclopentene + HBr card, Br₂ card with *Racemic?*, 3-tBu-cyclohexene + mCPBA with *Face: computed*, 390 px, Br₂/hν on methylcyclohexane, *Rank radicals*). Stereo seed cases in `seed-cases.json` are checked by ID code (either enantiomer when racemic), by `sides` (cis/trans face signs in a fresh conformer) or `cip` (acyclic), and with `mirror: true` also on the mirror-image substrate |
| `docs/ch7-study-guide.md`, `docs/ch7-app-gaps.md` | Ch 7 (alkenes) worksheet: how to solve each problem with the app, checked against Peter's key; and the audit of app gaps with the plan (P0/P1/P2) |
| `docs/worksheet-guide.md` | How to solve each Ch 6 worksheet problem with the Reactions tab (for Peter; update when behaviour changes) |
| `docs/mechanisms-plan.md` | **Next feature:** SN1/SN2/E1/E2 learning mode. Read this before starting on it. |

## Useful OpenChemLib facts (learned the hard way)
- Call `Resources.registerFromUrl('./resources.json')` before using the conformer generator. In Node, use `Resources.registerFromNodejs(path)`.
- `getRingSet()` only lists rings of up to 7 atoms. Use `isRingBond()` for bigger rings, as `namer.js` does.
- Stereo: `getAtomCIPParity` 1 = R, 2 = S; `getBondCIPParity` 1 = E, 2 = Z.
  - `getAtomParity() === 3` together with `isAtomStereoCenter()` means a stereocentre drawn without wedges.
  - Ring cis/trans with no CIP centres shows as `isAtomParityPseudo()`.
- Conformers: `new ConformerGenerator(seed)` with `initializeConformers(mol)`, then `getNextConformerAsMolecule()`. Minimise with `new ForceFieldMMFF94(mol, 'MMFF94s+').minimise()`.
- Heavy atoms keep their indices in conformers; hydrogens are appended after them.
- **Setting stereo by hand:** `getIDCode()` recomputes parities from 2D coordinates and ignores `setAtomParity`/`setBondParity`. To make a set parity stick: `setParitiesValid(0)`, `inventCoordinates()`, `setStereoBondsFromParity()`, then re-read via `Molecule.fromMolfile(m.toMolfile())` (see `buildProduct` in `reactivity.js`).
- `addBond(a, b, type)` ignores `type`; use `setBondType(addBond(a, b), type)`.
- **`getBond(a, b)` goes stale after `deleteBond()`/`addBond()`**: it reads cached neighbour arrays, and `deleteBond` renumbers the bond table, so it can return a *different* bond's index. Inside an edit sequence use `bondBetween(m, a, b)` from `reactivity.js` (a plain scan). This bug once made ring methyl-shift E1 products into alkanes.
- `buildChairs` can return a non-chair (twist-boat) for a very strained flip (e.g. tBu axial). A ring flip only swaps axial and equatorial, so derive that chair from the good one (`ringAntiCheck` in `predict.js`).
- **Stereo from 3D:** after placing atoms in a conformer, `setParitiesValid(0)` + `ensureHelperArrays(cHelperParities)` and `getIDCode()` read R/S from the 3D coordinates; `Molecule.fromIDCode(id)` then gives a 2D molecule with that stereo (`faces.js`).
- `ConformerGenerator.initializeConformers(mol)` adds hydrogens to the molecule it is given: pass a copy. Given a 2D copy mirrored by negating x, it still builds the *original* hand; round-trip the copy through `toMolfile()`/`fromMolfile()` first (atom order is kept).
- The generator samples two enantiomers differently (2i: 1.33 vs 1.41 face ratio), so anything scored over conformers must be generated from one canonical hand (`conformers` in `faces.js`).
- Compare structures with ID codes: `getIDCode()`. To ignore stereo use `CanonizerUtil.getIDCode(m, CanonizerUtil.NOSTEREO)` (or `stripStereoInformation()` on a copy). `new Canonizer(m, CanonizerUtil.NOSTEREO)` does **not** drop C=C geometry: E and Z still differ.

## Style
Retro Windows 95 look:
- teal desktop background, grey (#c0c0c0) bevelled windows, navy title bars;
- buttons that press in when clicked;
- "VT323" font for names, formulas and SMILES; yellow tooltips;
- black 3D viewers with green terminal-style text.

It must stay readable on a phone, with no sideways scrolling at 390 px wide.

## Workflow
```bash
npm install && npx playwright install chromium   # first time only
npm test                 # starts a local server on :8765 and runs all suites
npm run test:namer       # quick, Node only
npm run test:mech        # mechanism logic (density, placement), Node only
npm run serve            # look at the app at http://localhost:8765
```
Pushing to `main` deploys to GitHub Pages in about a minute.

For the mechanisms feature, follow the "Saving tokens" rules in `docs/mechanisms-plan.md`: logic tested in Node with one-line failures, run only the suite you're working on, `npm test` once before committing, never read `index.html` whole.

Write commit messages that explain *why*, not just what.
