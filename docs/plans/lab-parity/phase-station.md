# Phase Station: depth parity audit (5 Dec 2026)

Activity: `labkit/activities/phase-station/` (built, in progress; last commit ce9b25921 "Pressure and Forces screens (in progress)").
Our screens: States, Heating curve, Pressure, Forces. Models: `labkit/models/phases.js`, `labkit/models/particles.js`.
References: **states-of-matter** (3 screens: States, Phase Changes, Interaction) and **states-of-matter-basics** (2 screens:
States, Phase Changes). Both teacher guides plus both pages' embedded data were read.

Sources for each reference item: **[guide]** = the teacher guide's text; **[sim]** = from the reference simulation itself
(what its screens show but the guide's callouts do not spell out). [sim] items should be confirmed on the walk-through
before ship (2d), but none is speculative.

Legend: **HAVE** (cited), **PARTIAL** (there, but weaker or broken), **MISSING**. Citations are `activity.js:<line>`
(in `labkit/activities/phase-station/`) unless named otherwise.

---

## 1. Reference screens, item by item

### 1.1 States (both references; same screen in each)

| # | Reference item | Ours | Note |
|---|---|---|---|
| S1 | Choose a substance: neon, argon, oxygen, water [guide] | **HAVE** activity.js:242, phases.js:11-17 | We add iron. |
| S2 | Oxygen drawn as a two-atom molecule, water as an H₂O molecule (O with two H) that tumbles [sim] | **MISSING** | Every substance is one plain sphere (activity.js:179). Water and oxygen look the same as neon apart from colour. |
| S3 | Solid water shown with open space between molecules (why ice floats) [guide, Model Simplifications] | **MISSING** | Our solid is a square grid for every substance (activity.js:129). No "ice is less dense" story anywhere. |
| S4 | Jump to Solid / Liquid / Gas [guide] | **HAVE** activity.js:77-82, 263-265 | |
| S5 | Heat or cool the sample: a heater/cooler under the box [guide] | **HAVE** activity.js:245-250 (slider −3..3, Off) | Ours sticks where set; reference springs back to off by default (sticky is its option). Fine. |
| S6 | Thermometer, kelvin or Celsius [guide] | **HAVE** activity.js:194-204, 260-261 | Reference defaults to kelvin, ours to °C. |
| S7 | Watch the particles move: a real particle simulation (spacing, speed and arrangement come out of the forces) [guide "OBSERVE the motion"] | **PARTIAL** activity.js:119-160 | Ours is scripted: positions come from the solid/liquid/gas fractions of the heating-curve model, not from forces. Looks right, but nothing emerges (no clumping as it cools, no droplets, no surface). |
| S8 | Cooling toward absolute zero: motion slows and stops (basics prompt "describe a method to stop the atoms") [guide] | **PARTIAL** | States stops at each substance's `low` (water −40 °C, phases.js:12) and speed has a floor of 0.05 (phases.js:73): the particles never stop. Pressure can go near 0 (target ≥ 0.02, activity.js:364). |
| S9 | Pause, and step one frame at a time [sim; guide names it on Phase Changes] | **MISSING** | No pause on any Phase Station screen. Spring Street already has the pattern (spring-street/activity.js:359, 398-400). |
| S10 | Reset everything [sim] | **MISSING** | No per-screen reset; only leaving and re-entering the screen. |
| S11 | Slight gravity so the solid sits on the floor [guide] | **HAVE** activity.js:124-137 (packed from the bottom) | |
| S12 | The state named on screen [sim, via the selected button] | **HAVE** activity.js:182 (pill), 272-275 | Ours also gives "Melting: 40% liquid". |
| S13 | Projector / high-contrast colours [guide, query parameter] | **PARTIAL** | We follow the page's light/dark tokens (activity.js:15-22) but have no projector or high-contrast mode. |
| S14 | Keyboard and screen-reader access [sim] | **HAVE** activity.js:233-237, 282, 284 | Keys, live phase announcements, canvas label. |

### 1.2 Phase Changes (both references; the full one adds an adjustable substance)

| # | Reference item | Ours (Pressure screen) | Note |
|---|---|---|---|
| P1 | Neon, argon, oxygen, water [guide] | **PARTIAL** activity.js:323, 456 | Listed, but all four are the *same* atoms (particles.js:87-92: sigma 1, eps 1 for all; only `tripleK` changes the kelvin label). Changing substance does not change the atoms at all: the thermometer jumps (e.g. 20 K neon becomes ~220 K water) while the box keeps doing the same thing (activity.js:342). Reference resets the box to the new substance. |
| P2 | An adjustable substance: how strongly the atoms attract [sim, full version only] | **MISSING** | Only on our Forces screen (activity.js:579-581), not in the box. |
| P3 | Molecules drawn as molecules (O₂, H₂O) [sim] | **MISSING** | Spheres only (activity.js:382). |
| P4 | Heat and cool [guide] | **HAVE** activity.js:338, 364 | Moves the thermostat's setting. |
| P5 | Compress the sample: push the lid down [guide] | **HAVE** activity.js:339, 365, 438-444, 463 | Drag the handle, a slider, or `[` `]`. |
| P6 | Squeezing changes temperature as well as pressure (goal: "changing the volume can affect temperature, pressure, and state") [page goal] | **PARTIAL** | The thermostat is always on (`thermostat: true`, activity.js:328, 337; particles.js:198-202) and `moveLid` teleports atoms under the lid with no work (particles.js:216-219), so squeezing never warms the box. Pressure and state can change; temperature cannot. |
| P7 | Pump more particles in [guide] | **HAVE** activity.js:340, 466, `P` key | 4 atoms per press, up to 120 (particles.js:126). |
| P8 | The pump shows how many more particles fit (indicator bars) [guide] | **MISSING** | Only a "The box is full." toast after the fact (activity.js:340). |
| P9 | The pump's spout matches where particles enter [sim] | **PARTIAL** | The spout is drawn at the top of the tallest lid (activity.js:393) but atoms enter just under the *current* lid (particles.js:143-145). With the lid down the spout is above the lid and atoms appear out of nowhere. |
| P10 | Pressure gauge [sim] | **HAVE** activity.js:395-402, 482 | In "atm", averaged (activity.js:373). |
| P11 | Pressure comes from wall hits, so it is zero at 0 K [guide] | **PARTIAL** | Gravity's weight on the floor is counted as wall push (particles.js:163, 185), so a frozen block reads about 0.3 atm. Checked by running the model: reduced T 0.05 gives 0.32 atm. |
| P12 | Too much pressure: the lid blows off and particles escape [sim] | **HAVE** activity.js:374, 430-434, particles.js:222-226 | |
| P13 | Put the lid back, keeping what is left in the box [sim] | **PARTIAL** activity.js:435, 467 | Our "Put the lid back" throws the box away and restarts a fresh 48-atom *solid* (`restart(JUMP.solid)`): the escaped-atom count, temperature and state are lost. |
| P14 | Thermometer K/°C [sim] | **HAVE** activity.js:404-408, 472-473 | The mercury column saturates at reduced T 1.6 (activity.js:404) but the heater goes to 3.2 (activity.js:364): the top half of the heater range shows a full thermometer. |
| P15 | Pause and step [guide] | **MISSING** | |
| P16 | A qualitative interaction-potential (energy vs distance) graph for the chosen substance, beside the box [guide] | **MISSING** | We have the graph only on the Forces screen (activity.js:555-566). |
| P17 | A qualitative phase diagram with a marker for the box [guide] | **PARTIAL** activity.js:413-429, particles.js:228-249 | Drawn, with the box's point. But the point is a rescaling of thermostat temperature and gauge pressure onto a fixed schematic (activity.js:413), not tied to what the atoms are doing. Model run (box of 48, lid fully up): **"Jump to Liquid" (reduced T 0.48) reads "On the phase diagram: Gas"** (0.44 atm → below the triple-point pressure line); reduced T 0.30, atoms still a block (4.5 neighbours each), reads "Gas"; a dense hot gas pumped to 120 atoms at T 1.0 reads "Liquid". The readout contradicts the box. The reference deliberately keeps its marker *on* the coexistence lines to avoid this. |
| P18 | Triple point and critical point marked; supercritical region [guide legend] | **PARTIAL** activity.js:423-424, particles.js:236 | Labelled. Above the critical point `region()` returns 'fluid' but the readout says "Gas" (activity.js:484), so the supercritical idea is hidden. Melting and boiling points (Tm, Tb at 1 atm) are not marked. |
| P19 | Close or open the diagrams (teachers can hide the phase diagram) [guide] | **MISSING** | Always drawn. The guide tells teachers to have students close it if the simplification confuses them. |
| P20 | Reset all [sim] | **MISSING** | |
| P21 | Temperature comes from particle speeds and may change as particles are pumped in [guide] | **PARTIAL** | Measured from speeds (particles.js:148-152), but pumped atoms are pulled straight back to the set temperature by the thermostat. |
| P22 | Changes are slow so the box stays near balance [guide] | **HAVE** activity.js:364-365 (lid eases, heater ramps) | |
| P23 | Jump to a state | **HAVE (extra)** activity.js:341, 474-476 | The reference's Phase Changes screen has none. Ours only moves the thermostat target, so it takes time to get there. |

### 1.3 Interaction (states-of-matter only)

| # | Reference item | Ours (Forces screen) | Note |
|---|---|---|---|
| I1 | Pairs of the same atom: Ne–Ne, Ar–Ar, O₂–O₂ [guide "CHOOSE pairs"] | **HAVE** activity.js:512, 579 | Real Lennard-Jones σ and ε (Ne 275 pm, 35.6 K; Ar 340 pm, 120 K; O₂ 343 pm, 113 K). |
| I2 | Mixed pairs: Ne–Ar, Ne–O₂, Ar–O₂ (the two atoms different sizes) [sim] | **MISSING** | Both atoms always share one σ and ε (activity.js:515). Needs combining rules (σ = average, ε = geometric mean). |
| I3 | A custom pair: atom diameter and interaction strength [guide "create a custom set"] | **PARTIAL** activity.js:580-583 | Sliders exist, but the graph's axes are scaled by σ and ε (activity.js:520, 555-556) and the force arrows by ε/σ (activity.js:550). **So moving either slider leaves the curve and the arrows looking the same**; only the labels and the atom size change. A student cannot see that stronger attraction means a deeper well. |
| I4 | Adjust σ and ε by dragging on the curve itself [guide] | **MISSING** | No handles on the graph. |
| I5 | σ and ε marked on the curve [sim] | **PARTIAL** activity.js:563 | "lowest energy" with the depth number, but σ (where U = 0) is not marked. |
| I6 | Zoom the graph in and out [guide] | **MISSING** | |
| I7 | Drag the free atom [guide] | **HAVE** activity.js:569-572; keys at 573-576 | |
| I8 | Drag the dot on the graph [guide] | **MISSING** | `down()` only checks the atom (activity.js:569-570). |
| I9 | A pinned atom [sim] | **HAVE** activity.js:548 | |
| I10 | Forces: hide / total / attraction and repulsion parts [guide] | **HAVE** activity.js:551-553, 585 | |
| I11 | Released atom moves under the force [sim] | **HAVE with a flaw** activity.js:538-543 | No damping, so it swings in the well forever (that matches the reference). But the outer limit `rMax` sets v = 0 (activity.js:542), an invisible energy sink, and with reduced motion on the atom never moves at all (activity.js:538), so a reduced-motion student sees no attraction. |
| I12 | Put the atom back [sim] | **HAVE** activity.js:590 | |
| I13 | Reset all [sim] | **MISSING** | |
| I14 | Reads whether they pull, push or are at rest | **HAVE (extra)** activity.js:593-599 | Not in the reference. |

### 1.4 Tally

| | MISSING | PARTIAL |
|---|---|---|
| States (S1-S14) | 4 (S2, S3, S9, S10) | 3 (S7, S8, S13) |
| Phase Changes (P1-P23) | 7 (P2, P3, P8, P15, P16, P19, P20) | 9 (P1, P6, P9, P11, P13, P14, P17, P18, P21) |
| Interaction (I1-I14) | 5 (I2, I4, I6, I8, I13) | 2 (I3, I5) + I11 HAVE with a flaw |
| **Total** | **16** | **14** (15 counting I11) |

---

## 2. Learning goals and grades

**states-of-matter** (page): grades **High School, University**. Topics: Dipole, Interaction Potential, Atomic Bonding,
States of Matter. Goals (paraphrased):
1. A particle model of solids, liquids and gases. **Covered** (our goal 1).
2. Extend it to phase changes. **Covered** (goal 2).
3. How heating and cooling change the particles. **Covered** (goals 1-2).
4. How changing volume affects temperature, pressure and state. **Partial**: our goal 4 says pressure and the phase diagram; temperature never changes with volume (P6) and no challenge squeezes a gas into a liquid.
5. Relate a pressure-temperature diagram to the particles. **Partial**: the marker contradicts the box (P17).
6. Read interatomic potential graphs. **Covered** (goal 5).
7. How the forces relate to the potential. **Partial**: arrows and graph are side by side, but nothing shows that force is the slope of the curve.
8. What σ and ε mean physically, and how they shape behaviour. **Weak**: sliders do not visibly change the graph (I3); σ is not marked; ε is never linked to melting/boiling points.

**states-of-matter-basics** (page): grades **Elementary, Middle, High School**. Topics: Atoms, Molecules, States of
Matter. Goals:
1. Three states' characteristics. **Covered.**
2. Predict how temperature or pressure changes the particles. **Covered** (States + Pressure).
3. Compare particles in the three states. **Covered**, with the `which` challenge.
4. Freezing and melting in molecular detail. **Partial**: scripted animation (S7), and "molecules" are never drawn as molecules (S2).
5. Different substances have different melting, freezing and boiling points. **Covered and exceeded** (heating curve with real values, five substances).

**Grades.** Ours: 5-10 (activity.json `about.grades`; tags grade 5..10). The plan's table says **4-10**
(docs/plans/science-and-math-lab.md:298), so the activity and the plan disagree. Together the references run from
Elementary to University. Below grade 5 (NGSS 2-PS1-1, 2-PS1-4: heating and cooling can be reversed) and 11-12 (σ/ε,
the LJ potential) are uncovered. Proposed: grades 2-12, with the K-4 path being States plus the easy challenges, and 11-12
through Forces (step 8 of the plan).

**Standards.** Ours: 5-PS1-1, 5-PS1-2, MS-PS1-4, HS-PS1-3. Proposed additions (real ids):
- **2-PS1-4**: some changes from heating or cooling can be reversed (melt and refreeze).
- **MS-PS3-4**: how much energy it takes depends on the substance and its mass (the heating curve's specific and latent heats).
- **HS-PS3-2**: energy at the macroscopic scale as particle motion and as relative positions (the potential-energy well).
- **HS-PS1-3** is already there; its "electrical forces between particles" fits Forces.

---

## 3. Challenges vs the reference's prompts

The references have no scored challenges, only clicker questions and challenge prompts. Ours (activity.js:631-672):
melt, boil, meltTemp, mass, oxygen, boilPoint, condense, squeeze, well, which (10).

| Reference prompt | Our challenge | Status |
|---|---|---|
| Which screenshot is liquid water? | `which` (iron, readouts hidden) | HAVE (other substance) |
| Neon vs oxygen at 15, 30 and 45 K: which has the strongest attraction? | none | **MISSING**. Also impossible as things stand: Pressure's substances are identical apart from the kelvin label (P1). |
| Draw each substance solid, liquid, gas | jump buttons | PARTIAL (no draw or compare task) |
| Solid water vs the others; why ice floats | none | **MISSING** (S3) |
| A procedure to change a substance's phase | melt, boil, oxygen, condense | HAVE |
| How temperature changes the pressure in a container | none | **MISSING** (squeeze is volume only) |
| Predict speed and spacing when heating, cooling, squeezing | none scored | PARTIAL |
| How attraction and repulsion act between two atoms | `well` | HAVE |
| Link attraction strength to the energy graph | none | **MISSING** (I3) |
| Basics: stop the atoms moving | none | **MISSING** (S8) |
| Basics: why molecules stick together when you add more | none | **MISSING** (pump → condense) |

**Challenge flaws found:**
- `squeeze` (activity.js:652-657) checks `atm ≥ 5` from the smoothed gauge at the moment Check is pressed. The model reaches ~10 atm at the lowest lid, so it can be won, but the reading jitters ±10-15% (a few dozen atoms): Check can pass then fail at the same lid height. Needs a hold-for-2-seconds rule or a stable mean.
- `well` (activity.js:658-664): with no damping, any release away from exactly 2^(1/6)σ swings forever. In practice it can only be won by stepping with the keys to within 4% (16 steps of 10 pm from 544 to 384 for argon) or by letting go exactly there. The hint says so, but a drag-and-release player will see "still moving" every time. Either add light damping (as an option) or check the *time-averaged* position.
- `which` accepts only the exact word (activity.js:668-670). Fine, but a seg of three buttons would be fairer for young readers and for translation.
- Nothing is checked on Pressure for the phase diagram (no "put the point in the liquid region" task), so P17's inconsistency is not caught by tests either.

---

## 4. Our extras (not in either reference)

- **Heating curve screen**: temperature against energy added, drawn as it heats, melting and boiling flats named, the current point, energy in kJ (activity.js:205-230). The reference says outright that latent heat is not modelled.
- **Real melting and boiling points and specific and latent heats** for five substances (phases.js:11-17).
- **Iron**, a metal with real high-temperature numbers.
- **A scale**: mass shown the whole time, and conservation of mass as a goal and a challenge (activity.js:191-192, 637-645).
- **Melting %/boiling %** readouts and plain-words particle descriptions (activity.js:272-278).
- **Readouts hidden** for inference challenges (`which`).
- **Atoms pulling / pushing / at rest, in words** on Forces (activity.js:593-599).
- **Jump to a state** on Pressure.
- **Ten scored challenges** with stars, hints, Guided / On my own (the shell), read aloud, keyboard play.
- Screen-reader canvas labels and live phase announcements (activity.js:282-284).

---

## 5. Engineering findings (read critically: Pressure and Forces are new and untested)

1. **No tests for the new screens.** `tests/unit/labkit-phase-station.test.js` only names "Pressure" and "Forces" on the home page (line 22); no test opens either screen. `particles.js` has **no model test** at all (`tests/unit/labkit-models.test.js` covers phases only). Plan 5 needs both: a model test and the browser test reaching every depth.json item.
2. **Phase diagram readout contradicts the box** (P17): shown above by running the model.
3. **Substances on Pressure are cosmetic** (P1). The kelvin mapping through `tripleK` does put neon "hotter" than argon at the same kelvin, which is the right ordering, but water (hydrogen bonds, open ice, a melting line that leans backwards) and oxygen (two atoms) are not modelled; `ATOMS[].sigma/eps` (particles.js:88-91) are dead fields.
4. **Put the lid back restarts the experiment** (P13).
5. **Weight counted as pressure** (P11).
6. **Squeezing never warms the gas** (P6): always-on thermostat, lid moves by teleporting atoms.
7. **Pump**: atoms enter at a fixed x = 0.6 with no overlap check (particles.js:145); the force clamp (r ≥ 0.8, particles.js:167) and VMAX (particles.js:191) stop blow-ups, but a new atom can land on a solid and kick it. With the lid at its lowest (3), `y = h − 1.2 − 2·rand` can be below the floor (y < 0.5): the wall rule then bounces it, but it starts inside the floor. The spout is drawn in the wrong place (P9).
8. **Forces sliders change nothing visible** (I3): the axes and arrows are normalised by σ and ε.
9. **Reduced motion freezes Forces** (I11): needs a non-animated route (jump to the end state, or step by a button).
10. **Thermometer saturates** at half the heater's range (P14).
11. **Stale header comment**: activity.js:2-4 still says "Screens: States and Heating curve; eight challenges".
12. **"fluid" region is read as "Gas"** (activity.js:484): the supercritical region is drawn but never named.
13. **Only English strings** (strings.js exports `{ en }` only). Plan 0 needs 13 languages.
14. Plan grades (4-10) and the activity (5-10) disagree.

---

## 6. To be above parity: prioritized additions

Priority order: first fix what is wrong, then close parity, then go above it. Size: S ≤ half a day, M 1-3 days, L ≥ 1 week.

**A. Fix before ship (correctness)**
1. **Phase-diagram marker from the atoms, not a rescale.** Classify the box's state from structure (mean neighbours, as in the model run: about 4.5 solid, 2.5-3.5 liquid, under 1.5 gas) and keep the marker on the matching region or line, like the reference's "on the coexistence line" rule. Name the supercritical region. Test: each Jump-to lands the marker in its region. **M**
2. **"Put the lid back" keeps the box** (atoms left, temperature) and just closes the top. **S**
3. **Forces: fixed axes (pm and K)** so size and strength visibly move the well; arrows in real units. **S**
4. **Pressure only from motion** (take gravity's static weight out of the gauge, or drop g to near 0 for the gauge), so 0 K reads 0. **S**
5. **Pump**: draw the spout where atoms enter; spawn without overlap; keep y above the floor. **S**
6. **Thermometer range** matches the heater's range. **S**
7. **Stable Check for `squeeze`** (mean over 2 s) and **`well`** (time-averaged position, or optional damping). **S**
8. **Tests**: a `particles.js` model test (LJ force/potential, rest distance, pressure ∝ N·T/V for a hot dilute gas, lid blow-off, escape) and browser tests that open Pressure and Forces and use every depth.json item. **M**
9. **Substance changes the atoms**: switching substance resets the box to that substance (as the reference does). **S**

**B. Close parity**
10. **Pause and step** on every screen (reuse Spring Street's controls). **S**
11. **Reset** per screen. **S**
12. **Molecules drawn as molecules**: O₂ as two joined spheres, H₂O as O with two H that tumble, in States and Pressure. **M**
13. **Ice with open spacing, and "ice floats"**: a water-specific solid lattice (hexagonal, wider spacing) so ice takes more room than liquid water; a sentence and a challenge. **M**
14. **Adjustable substance** in the Pressure box (attraction slider), driving real ε in the model. **M**
15. **Interaction-potential mini graph** on Pressure, for the chosen substance. **S**
16. **Pump capacity bars** on the pump. **S**
17. **Open and close** the phase diagram and the energy graph (collapsible panels). **S**
18. **Mixed pairs** on Forces (Ne–Ar, Ne–O₂, Ar–O₂) with combining rules and two atom sizes. **S**
19. **Drag σ and ε handles on the curve**, drag the graph's dot, zoom the graph. **M**
20. **Squeezing can warm**: an "insulated box" switch that turns the thermostat off so the lid does work (moving-wall reflection), letting students see volume change temperature (page goal 4). **M**
21. **Cool to absolute zero** on States (extend `low` for the run toward 0 K, with the slowdown near 0 K) so "stop the atoms" is possible. **S**

**C. Above parity**
22. **A true particle simulation on States** as an option ("Real atoms" view) using `particles.js`, so the Explore picture and the heating curve agree; keep the scripted view for young grades. **L**
23. **Force is the slope**: on Forces, a tangent line at the dot and a force-vs-distance graph under the energy graph. **S**
24. **Energy bar on Forces**: kinetic + potential = total, a horizontal total-energy line on the well (turning points visible). **S**
25. **Link ε to boiling points**: a table or chart on Forces of ε against each substance's boiling point (from phases.js), so "stronger attraction → higher boiling point" is a thing you see, not just read. **S**
26. **Real phase diagrams** for water (backward-leaning melt line) and CO₂ (sublimes at 1 atm: dry ice), with the 1 atm line drawn, as a second diagram view. Resolves the leftOut item. **M**
27. **Cooling curve and supercooling/evaporative cooling note** on the Heating curve screen (draw the trail backwards when cooling, mark "freezing" and "condensing" by name). **S**
28. **Heating curve with mass and power**: choose 50/100/200 g and heater power, see how the flat parts stretch (MS-PS3-4). **M**
29. **A data table** on Heating curve (time, energy, temperature, state), copyable, from the kit's shared table. **S**
30. **Sublimation and deposition** (dry ice, iodine), and **evaporation below boiling** as words on the curve. **S**
31. **New challenges** (each **S**):
    - *Strongest attraction*: at 30 K, which of neon, argon, oxygen is still solid? (needs fix 9 and real ε)
    - *Heat raises pressure*: closed box, raise the pressure to X atm by heating only.
    - *Squeeze it to a liquid*: turn a gas into a liquid by pushing the lid down at constant temperature.
    - *Stop the atoms*: cool until the thermometer reads 0 K (or below 1 K).
    - *Ice floats*: which takes more room, 100 g of ice or 100 g of liquid water?
    - *Stronger well*: make the custom pair's well twice as deep; predict whether it boils hotter.
    - *Read the phase diagram*: put the point in the liquid region; then predict the state at a given point.
    - *Supercooled?/Latent heat*: how many kJ to melt 100 g of ice (33.4 kJ) from the curve.
32. **Accessibility**: a non-animated Forces route under reduced motion; a sonified gauge or periodic spoken pressure; high-contrast palette; the `which` answer as three buttons; translated strings (13 languages). **M**

---

## 7. Suggested depth.json changes

- Add to `states`: "cooling all the way to absolute zero, where the particles stop"; "water and oxygen drawn as molecules"; "ice with room between its molecules"; "pause and step"; "reset".
- Add to `pressure`: "an attraction slider for a made-up substance"; "the energy-between-two-atoms graph for this substance"; "the pump shows how many more atoms fit"; "open and close the diagrams"; "pause and step"; "an insulated box: squeezing warms it".
- Add to `forces`: "two different atoms: neon and argon, neon and oxygen, argon and oxygen"; "drag the dot on the graph"; "drag the well's depth and width on the graph"; "zoom the graph"; "the size and depth marked on the curve".
- `leftOut` should say why molecules are spheres, if that stays (it should not), and keep the phase-diagram reason but add that the marker follows the atoms' state.
