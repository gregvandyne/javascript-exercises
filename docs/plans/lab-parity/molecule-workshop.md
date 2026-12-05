# Depth parity: Molecule Workshop vs reference "build-a-molecule"

Internal checklist (docs/plans/science-and-math-lab.md 2d, 7a). Our activity: `labkit/activities/molecule-workshop/`
(activity.js 828 lines, strings.js, activity.json, depth.json), model `labkit/models/molecules.js`, seed
`seed-games/molecule-workshop.json`. Line numbers below are `activity.js` unless another file is named.
Sources for the reference: `ref/build-a-molecule.txt` (teacher guide, June 2023) and `ref/build-a-molecule.html`
(page JSON, the `en` entry).

Status key: HAVE = we do it (cited); PARTIAL = we do some of it, or it is hard to find; MISSING = not there.

## 1. Reference screens and items

### Screen 1: single-molecule collection ("construct simple molecules from atoms and create a collection")

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 1 | Buckets of atoms to grab from | HAVE | Jars: layout 159-163, drag out of a jar 361-368, tap a jar adds and bonds to the selected atom 405-407, drawJar 579-602; counts per jar. depth.json one: "kits of atoms to build from". |
| 2 | Atoms join into a molecule when dropped near each other | HAVE | trySnap 227-239, attach 212-224 (lays bonds at a sensible paper angle, idealSep 205-210); dashed preview of where it will bond 541-546. |
| 3 | Molecule name shown once it is complete | HAVE | Name + formula pill over each finished molecule 553-560; spoken/announced 649-655 ("You made {name}!"). |
| 4 | Collection boxes, each wanting one molecule | HAVE | KITS.one 18-28 (9 kits), drawBox 603-618 with a spinning 3D thumbnail 610. depth.json one: "goal boxes that each take one molecule". |
| 5 | Put a finished molecule into its box | HAVE | Drop on box 411-412, intoBox 276-299 (also explains "right atoms, bonds still open", 280-286); side panel "Put in box" 670, 711; wheel item 432. |
| 6 | Scaffold: when a molecule first fits a box, the box flashes and an arrow shows where it goes | PARTIAL | Our flash fires only after a molecule is put in (290, 605). No cue on the bench or box when a finished molecule matches an open box; only the side panel's "Put in box" button becomes enabled (670). |
| 7 | When a collection is complete a new one appears (first one fixed, then random) | PARTIAL | "Every box is full. Try the next kit!" toast/voice/confetti 293-296, but the student must press Next kit (661). Nine fixed kits in a fixed order (18-28); nothing random, no endless supply. |
| 8 | 3D view of a molecule | HAVE | view3d 718-763: drag to turn, spin toggle, symbols toggle, shape name, bond angle, lone pairs on the central atom. depth.json "a 3D view to turn". |
| 9 | Reset the collection | HAVE | Reset kit 663 (hidden inside challenges, correctly). depth.json "reset a kit". |
| 10 | Return atoms to the buckets | HAVE | Drop on the jar row 410; toJar 265-269; wheel "Back in the jars" with Undo 465-473; Clear the bench 634. |
| 11 | Break a molecule apart (a button above the molecule) | HAVE | apart 270-275 via the hold/right-click/Enter wheel 431 and the side panel "Take apart" 710. Note: no one-tap visible button on the bench, so it is less discoverable than the reference. |
| 12 | Disconnect one atom: tap the atom, its bonds highlight, tap a highlight to cut | HAVE | Different gesture: Cut bonds toggle 321-325, 632-633 (bond under pointer turns red 526-530); per-bond Cut in the side panel 694. |

### Screen 2: several of a molecule ("discover the meaning of coefficients")

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 13 | Boxes that need several copies of a molecule (coefficient in front) | HAVE | KITS.many 29-39; box label "2H₂O" with the coefficient in front 612; depth.json many. |
| 14 | Compare your collection to the goal (how many in, how many wanted) | HAVE | "have/need" on the box 614, side panel row 668. |
| 15 | Explore different kits | HAVE | ‹ / › kit stepper 661, nine kits per screen, kit remembered (770). |
| 16 | Break apart, return atoms, 3D (as screen 1) | HAVE | Same bench (mountBench is shared). |

### Screen 3: open play ("construct larger molecules ... find patterns in names ... compare connectivity")

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 17 | Build larger molecules (organic and biological ones) | HAVE | Free build: every jar unlimited 142; library includes benzene, aspirin, caffeine, glycerol, alanine (molecules.js NAMES). |
| 18 | Kits with a variety of atoms, including B, S, Si, P, Cl, F, Br and more | PARTIAL | 10 elements: H C N O F Cl Br I S P (ALL, line 12; molecules.js ELEMENTS 6-17). Missing boron and silicon (and any further ones). One combined set, no separate themed kits to step through. depth.json leftOut is empty, so these gaps have no stated reason (breaks the 2d rule). |
| 19 | Names for a very large set of structures (thousands), common name where one exists, systematic otherwise | PARTIAL | 361 named molecules (molecules.js LIBRARY; checked with node). Unnamed finished structures say "A finished molecule: {formula}. The workshop doesn't have a name for it." (strings.js 26). Names are common/systematic mix (e.g. 2-Methylpentane, Isobutane). |
| 20 | Explore naming: patterns in the names of similar compounds | MISSING | The "found" log is a flat chip list in found order (676-681). Nothing groups methane/ethane/propane/butane, alcohols, acids, chloro- compounds, or explains meth-/eth-/prop-/but-, -ane/-ene/-yne/-ol. |
| 21 | Compare the connectivity of compounds (isomers) | HAVE | Isomers told apart by a graph signature (molecules.js signatureOf 296-317); challenge "Same atoms, new molecule" 800-804; names like 1-propanol vs 2-propanol. |
| 22 | Molecules found counter | HAVE (extra-ish) | "Molecules found: n of 361", saved per player (135, 676-681). |

### Representations and model choices the guide describes

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 23 | Flat, Lewis-dot-like picture on the play area | PARTIAL | Flat 2D ball-and-bond picture with bond order drawn (517-524) and open-bond stubs (531-540). Lone pairs are never drawn as dots; the 3D card only states their number (strings.js 82). |
| 24 | Ball-and-stick 3D with real geometry | HAVE | render3d 56-95, shape3d (molecules.js 433-), angle 724; plus shape name (strings.js 84-89). |
| 25 | One name and one 3D shape per structure, always the same | HAVE | identify by formula + signature (molecules.js 314-318), buildOf for the 3D (99, 719). |
| 26 | Bonds not shown while building (designed for middle school) | n/a (we exceed) | We show bonds and their order, and let the student set single/double/triple (cycle 300-306). |
| 27 | Only substructures of real molecules can be built (C-C-C yes, Cl-Cl-Cl no) | n/a (different choice) | We allow any structure the valences permit and flag unknown/unfinished ones (made.unknown, unfinished). This teaches valence better; keep, but say so in depth.json. |

### Options and access (guide's Customization section, page)

| # | Reference item | Status | Ours / note |
|---|---|---|---|
| 28 | Pick which screens, and the starting screen | HAVE | Lesson chapter / lock (labkit/core/lab.js 380-411); seed `lab.screens`. |
| 29 | Choose the language | PARTIAL | strings.js has `en` only (labkit/build.mjs 67-73 accepts more); the plan promises 13 languages. |
| 30 | Sound muted or off | PARTIAL | Sound effects always play (lab.js 36); the speaker button toggles read-aloud only (lab.js 176-179). |
| 31 | Turn off external links | n/a | We have no external links. |

## 2. Learning goals and grades

Reference (page, `en`): grades Middle School, High School, University. Topics: Molecules, Molecular Formula, Isomers,
Molecular Structure. Keywords include bonds, chemical formula, coefficients, subscripts, bond order, nomenclature.
Learning goals:

| Reference goal | Our coverage |
|---|---|
| Describe the difference between an atom and a molecule | PARTIAL: topic "Atoms and molecules" (activity.json 51) but no goal or challenge asks for it. |
| Build simple molecules from atoms | HAVE: goal 1; challenges water, ammonia, co2. |
| Distinguish the coefficient and the subscript | HAVE: goal 3; Many molecules screen; challenges twoWater, threeH2. |
| Construct molecules from the chemical formula | HAVE: goal 1; every build challenge gives a formula. |
| Associate common names with multiple representations | PARTIAL: name + formula + flat + 3D are all shown together, but no task asks the student to match them (no name↔formula↔picture question). |
| Experiment with combining atoms to build larger molecules | HAVE: Free build; challenge ring, burn. |

Grades: ours `5-8` (activity.json 59; tags grade 5-8). Plan row says 5-10, reference reaches high school and university.
GAP: no 9-10 depth yet (plan step 8). Standards: 5-PS1-1, MS-PS1-1 (good fit). Candidate for HS: HS-PS1-1 (outer
electrons and bonding patterns) once valence/Lewis depth is added. Our extra goals (valence counts, 3D shape and angle)
go beyond the reference.

## 3. Challenge screen

The reference has no separate game screen. Its challenge is built in: fill the collection boxes (screens 1-2), plus
the guide's sample prompts.

| Reference challenge / prompt | Ours |
|---|---|
| Fill the collection boxes (endless, random after the first) | PARTIAL: 18 kits to fill, but kits are not scored, not random, and not a challenge (no stars). |
| Complete a set number of collection boxes | MISSING as a challenge. |
| Build a molecule from its chemical formula | HAVE: water, ammonia, co2, ethyne, ring (793-813). |
| Generate the chemical formula from a picture of the molecule | MISSING: no question where the student writes or picks a formula. |
| Molecule name vs chemical formula | MISSING as a task (both are displayed). |
| Coefficient vs subscript | HAVE: twoWater, threeH2. |

Our nine challenges (seed `lab.challenges`): Water, Ammonia, Double bonds, Two of them, Coefficients, Triple bond,
Same atoms new molecule, Use every atom, A ring; stars 1-3, Hint, Check feedback (labkit/core/lab.js 334-376). All are
"build" tasks on the Free build bench.

## 4. What we have that the reference does not

- Bond order under the student's control: single/double/triple by tapping a bond (300-306), with a friendly "no room"
  message; the reference hides bonds.
- Open-bond stubs on each atom (531-540) and "Not finished: n bonds still open" (strings.js 27), so valence is visible.
- "Almost: right atoms, bonds still open" coaching when dropping on a box (280-286).
- Take a molecule back out of a filled box, rebuilt and laid flat (takeOut 328-347).
- Hold-to-edit wheel: Copy (from atoms left), Turn, Flip, Take apart, Put in box, Back in the jars with Undo (421-487).
- 3D card with VSEPR shape name, bond angle and lone-pair count, spin and symbol toggles (718-763).
- Spinning 3D thumbnails in the boxes (610).
- Unknown/unfinished structure detection instead of a hard block.
- A full keyboard and screen-reader path: side panel for every action (620-715), arrow keys, Enter for the menu, Delete
  (488-498), live announcements, read aloud of goals/hints/names.
- Nine scored challenges with hints, including isomers, combustion products (conservation of atoms) and a ring.
- Saved "found" log across sessions.

## 5. To be above parity (prioritized)

1. **(S) Match cue and auto next kit.** When a finished molecule fits an open box: glow that box and draw a soft arrow
   from the molecule to it, and say it. When a kit is full: offer the next kit in the toast with one button, and after
   the nine fixed kits, generate fresh kits from the library at the screen's difficulty (endless, like the reference).
2. **(S) depth.json honesty.** Add leftOut entries with reasons for boron/silicon, the size of the name list, fixed
   valence (no SO₂/H₂SO₄/PCl₅), radicals and ions, and "any valence-legal structure can be built". The 2d rule requires
   a stated reason.
3. **(M) Formula and name questions (new challenge kinds).** "Write the formula" from a 3D picture (formula keypad
   with element buttons and subscript digits); "Which name goes with this formula?"; "How many hydrogen atoms in
   3H₂O?" (coefficient × subscript); "Name or formula?" sort. Covers the reference's sample prompts and goal 5.
4. **(M) Collection challenges.** "Fill two kits" on One molecule and "Fill a kit with coefficients" on Many molecules,
   scored with stars (the reference's main challenge, now graded).
5. **(M) More elements and themed kits on Free build.** Add boron (3 bonds) and silicon (4 bonds); kits to step through
   (fuels and hydrocarbons, body and food molecules, halogens, nitrogen compounds, "all"). Grow the library toward
   600+ with BH₃, BF₃, SiH₄, SiCl₄, SiF₄, boric acid, and more organics.
6. **(M) Name families.** Group the found log by family (alkanes, alkenes, alkynes, alcohols, acids, ethers, esters,
   halides, rings) with the name pattern for each (meth-/eth-/prop-/but-; -ane/-ene/-yne/-ol/-oic acid). A "Name
   patterns" challenge: build propane after seeing methane and ethane.
7. **(M) Lewis view.** A toggle on the bench that draws lone pairs as dot pairs and bonds as lines (a true Lewis
   structure), with a matching flat card in the 3D panel. Bridges to Shape Shifters.
8. **(S) Visible take-apart.** A small "Take apart" button over the selected molecule on the bench (the wheel stays).
9. **(M) Atom vs molecule.** A short goal and challenge: sort cards into atom, molecule of an element (O₂), molecule of
   a compound (H₂O); add the goal to `about.goals`.
10. **(L) High school depth (plan step 8).** Expanded valence for S and P at grades 9-10 (SO₂, SO₃, H₂SO₄, H₃PO₄, PCl₅,
    SF₆), formal charge readout, widen grades to 5-10 and add HS-PS1-1.
11. **(S) Sound effects toggle** in the shell, separate from read aloud (helps every activity).
12. **(L) Translations** of strings.js into the 13 languages (molecule names included; the reference only translates
    the box molecules).
13. **(S) Accessibility extras:** a "describe the bench" button that reads every piece and its open bonds; a
    high-contrast element palette option (H is near-white on a light bench).

## Counts

- Screen, representation and option items (#1-31): MISSING 1 (#20), PARTIAL 7 (#6, #7, #18, #19, #23, #29, #30).
- Challenges (section 3): MISSING 3 (set number of boxes, formula from a picture, name vs formula), PARTIAL 1 (box
  collections not scored).
- Learning goals: PARTIAL 2 (atom vs molecule; names with representations).
- Total: MISSING 4, PARTIAL 10.
