# Depth parity: Atom Forge vs reference "build-an-atom"

Internal checklist (docs/plans/science-and-math-lab.md 2d, 7a). Our activity: `labkit/activities/atom-forge/`
(activity.js 401 lines, strings.js, activity.css, activity.json, depth.json), model `labkit/models/atoms.js`, seed
`seed-games/atom-forge.json`, shell `labkit/core/lab.js`. Line numbers are `activity.js` unless another file is named.
Reference sources: `ref/build-an-atom.txt` (teacher guide, March 2026: Atom, Symbol and Game screens) and
`ref/build-an-atom.html` (page JSON).

Status key: HAVE / PARTIAL / MISSING.

## 1. Reference screens and items

### Screen 1: Atom ("how identity, net charge and mass are decided")

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 1 | Track the number of protons, neutrons, electrons | HAVE | Particles panel with a row per kind, − / count / + (254-263, refresh 302-303). depth.json atom. |
| 2 | Build from buckets of protons, neutrons, electrons | HAVE | Buckets layout 123-124, drawBucket 185-197 ("{n} left"), drag in 214-220/237-243. depth.json "a bucket of ..." ×3. |
| 3 | Take particles back out | HAVE | Drag an electron (outermost) or a nucleon out 222-234; side − buttons 259; Shift+P/N/E 244-248. |
| 4 | Identify the element | HAVE | "Element: {name} ({sym})" 307; periodic table (Z 1-20) with the element lit 286-296, 318. On the stage the name is not drawn (only in the side panel and on the Symbol card): small gap vs the reference, which labels it at the atom. |
| 5 | Net charge | HAVE | "Net charge: +1" 309 with a −10..+10 meter 310-312 (activity.css 168-170). |
| 6 | Mass of the atom/ion | HAVE | "Mass number: A" 314. No pictorial scale/balance, and no worked sum (protons + neutrons). |
| 7 | Neutral atom or ion | HAVE | out.atom / positive / negative 315 (strings.js 102-104). |
| 8 | Shell (orbit) model of electrons | HAVE | Dashed shells and electrons on them 154-158; shells 2-8-8-8 (atoms.js 40, 55-60); "Electron shells: 2, 8, 1" 316. |
| 9 | Show/hide each readout box | HAVE | Show: Element name, Net charge, Mass number, Stable or unstable 282-284. |
| 10 | Reset / empty | HAVE | Empty the atom 103, 264-265; key 0 247. |
| 11 | Nucleus drawn enlarged | HAVE | nucleonSpots 30-38, 171. |
| 12 | A missing inner electron is refilled from outside (no excited states) | HAVE | Shells are recomputed from the count (atoms.js 55-60); electrons leave from the outside in (222). |

### Screen 2: Symbol ("interpret atomic symbols")

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 13 | Electron cloud model | HAVE | Shells/Cloud switch 279-280; cloud grows and darkens with electrons 159-165 (on both screens). |
| 14 | Atomic symbol: mass number, atomic number, charge around the element symbol | HAVE | Symbol card 198-209: A top left, Z bottom left, charge top right. depth.json symbol. |
| 15 | Stable or unstable nucleus | HAVE | Pill under the atom 174-177; nucleus shakes when unstable 107, 142; atoms.js STABLE lists 11-33. |
| 16 | Preference: charge written sign-first or sign-last | MISSING | chargeText always gives "2+" (atoms.js 62-66); no option. |

### Screen 3: Game (4 levels, 5 questions each)

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 17 | Levels grouped by skill (4) | PARTIAL | 8 single challenges in a row (363-387), not grouped by skill. |
| 18 | 5 questions per level, new ones each time | MISSING | Each challenge is one fixed question; replaying gives the same atom. |
| 19 | Level 1: identify the element from its particles | PARTIAL | One item, "Which element?" (376-382, sodium only). |
| 20 | Level 2: calculate the mass number or the charge | PARTIAL | "Count the particles" (366-375) asks p/n/e for lithium-7; no item asks for the mass number or charge as the answer. |
| 21 | Level 3: fill in missing parts of a symbol | MISSING | Symbol-screen challenges (carbon13, fluoride, magnesium 383-385) go the other way: build from a written symbol. The student never writes Z, A or the charge. |
| 22 | Level 4: mixed review | MISSING | |
| 23 | Optional timer | MISSING | |
| 24 | Best score (and best time) kept | PARTIAL | Stars per challenge, saved and flushed (lab.js 354-357); total stars on the home card (lab.js 260-266). No time. |
| 25 | Go back to the other screens while answering | MISSING | A challenge clears the screen tabs (lab.js 231-236, level 333); only Home is reachable. |
| 26 | Teacher chooses which levels appear | PARTIAL | A lesson step can lock one challenge (lab.js 380-384, 409), not a chosen set. |

### Access and options (guide's Inclusive Features and Customization; page a11yFeatures [0,1,5,7])

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 27 | Basic sound feedback | HAVE | ctx.sfx on every add/remove/check (85, 94; lab.js 36). |
| 28 | Screen-reader description (core) | HAVE | Stage label with live counts 319, element announced 109, live region and toasts (lab.js 183-191), side panel controls with aria-labels 259-260. Not a full scene description (where electrons sit, stable or not is not in the label). |
| 29 | Keyboard and focus highlights | HAVE | P/N/E, Shift, 0 (244-248); focus-visible rings (labkit/core/lab.css 51, 104). |
| 30 | Pan and zoom / big text | HAVE | Browser zoom; big text from the support setting (lab.js 161). |
| 31 | Language choice | PARTIAL | strings.js `en` only. |
| 32 | Screens and start screen chosen by URL | HAVE | Lesson chapter / lock (lab.js 405-411). |

## 2. Learning goals and grades

Reference (page `en`): grades Middle School, High School, University. Topics: Atomic Structure, Atoms, Atomic Nuclei,
Isotope Symbols. Keywords include Bohr model, periodic table, mass number, ion, valence, elements.

| Reference goal | Our coverage |
|---|---|
| Use p/n/e counts to draw a model, identify the element, find mass and charge | HAVE: goals 1, 3, 4; Atom screen. |
| Predict how adding/removing a proton, neutron or electron changes element, charge, mass | PARTIAL: goal 2 explains why protons decide the element, but no predict-then-check task. |
| Use element name, mass and charge to find p/n/e | HAVE: goal 5; challenges count, carbon13, fluoride, magnesium. |
| Define proton, neutron, electron, atom, ion | PARTIAL: the neutral/ion line (strings.js 102-104) only; no definitions or glossary. |
| Write an isotope symbol from p/n/e | PARTIAL: the card writes it for the student; no task asks the student to write one. |

Also in the reference keywords: "valence". Ours computes the outer-shell count (atoms.js 70 `outer`) but never shows
it: PARTIAL.

Grades: ours `6-8` (activity.json 60). Plan row says 6-10; the reference reaches high school. Standards: MS-PS1-1 only.
Candidates: HS-PS1-1 (outer electrons, periodic patterns) and HS-PS1-8 (stable/unstable nuclei) for the 9-10 depth.

## 3. Challenge screen: reference vs ours

Reference game: Level 1 identify element; Level 2 mass number or charge; Level 3 fill in symbol; Level 4 mixed; 5
questions per level; timer; best score and time; review the other screens while playing; teacher picks levels.

Ours (seed `lab.challenges`): Hydrogen, Helium, Count the particles, Which element?, Carbon-13, A negative ion, A
positive ion, A stable boron. Strong points: build tasks with targeted Check messages (want 353-361: protons first,
then neutrons, then electrons, then stability), hints, stars.

**Defect found (verify and fix first):** in the build challenges and in "Count the particles", the answers are on
screen. The Particles panel always shows the three counts (302), and the stage's aria-label speaks them (319), even
when `set({ lock: true })` is used for "Count the particles" (367): the student can copy 3, 4, 3. The build challenges
(hydrogen, helium, carbon13, fluoride, magnesium) leave Element, Net charge and Mass number visible, so Check is
satisfied by watching the readouts rather than reasoning. The reference's game hides what is being asked.

## 4. What we have that the reference does not

- Elements 1-20 (the reference guide gives no range; ours reaches calcium) with a lit periodic table on the Atom
  screen too.
- Stability and the cloud model on both screens, not only on Symbol.
- A charge meter (−10..+10) beside the number.
- Particle +/− buttons and keyboard shortcuts for every drag; 0 empties.
- Check feedback that tells which particle is wrong and why (strings.js 145-155).
- Hints, stars, read aloud of goals and feedback.
- Reduced motion: electrons stop turning and the nucleus stops shaking (133, 142).

## 5. To be above parity (prioritized)

1. **(S) Hide what a challenge asks.** Add `hide.counts` (Particles panel numbers and the stage label's counts) and use
   it in "Count the particles"; hide Element/Charge/Mass readouts in the build challenges (or offer them only after a
   miss, as a scaffold).
2. **(L) A generated question bank.** Four tiers of five items, made from the model each play: (a) particles → element
   (pick on the periodic table); (b) particles → mass number or charge (typed); (c) symbol with one or two parts blank
   → fill them; (d) symbol → build it; (e) built atom → write its symbol; mixed tier. Optional timer, best score and
   best time per tier, and the Atom/Symbol tabs available while answering. This exceeds the reference by adding the
   build ↔ symbol directions it lacks.
3. **(S) Charge notation option:** 2+ or +2, remembered per player, used on the card and in challenge text.
4. **(M) Predict, then check.** Challenges that show an atom and ask "add one proton: what is it now?" (element, charge,
   mass each as a choice), then let the student do it and see. Covers the reference's goal 2.
5. **(S) Worked readouts:** "Mass number = 6 protons + 7 neutrons = 13" and "Net charge = 6 − 7 = −1" under a "Show the
   math" toggle; the element name drawn under the atom on the stage.
6. **(S) Outer electrons readout** ("2 in the outer shell") with the shell highlighted; feeds Molecule Workshop's
   valence story.
7. **(M) Write a symbol challenge** using an editable symbol card (A, Z, symbol, charge fields); covers goal 5.
8. **(M) Word cards:** proton, neutron, electron, nucleus, atom, ion, isotope; tap a particle or a word in a readout
   to see its card (read aloud). Covers goal 4.
9. **(S) Mass in atomic mass units** as an optional second line (uses atoms.js `weight` and isotope masses), the bridge
   to Isotope Island.
10. **(M) Isotope strip** on the Atom screen: the element's stable mass numbers as chips (atoms.js `stable`), the
    current one lit; links to Isotope Island.
11. **(M) 9-10 depth:** grades 6-10, HS-PS1-1; sublevel/orbital note for Z > 18 (K, Ca fill 4s), ionisation patterns.
12. **(S) Fuller screen-reader description:** a "Describe the atom" button: shells and their electrons, nucleus makeup,
    stable or not, neutral or ion.
13. **(S) Sonified charge:** a rising/falling tone on add/remove to hear the charge move (optional, with sound).
14. **(L) Translations** into the 13 languages.
15. **(S) depth.json:** add the Game-screen items above, and leftOut reasons for anything not done (e.g. sign-first
    notation if declined).

## Counts

- Screen and option items (#1-32): MISSING 6 (#16, #18, #21, #22, #23, #25), PARTIAL 6 (#17, #19, #20, #24, #26, #31).
- Learning goals: PARTIAL 3 (predict changes, definitions, write a symbol) + valence keyword PARTIAL.
- Total: MISSING 6, PARTIAL 10. Plus one defect (answers visible in challenges).
