# Depth parity: Spring Street (built) vs masses-and-springs, masses-and-springs-basics, hookes-law

Internal checklist (plan section 7: never shipped). Read-only audit of
`labkit/activities/spring-street/{activity.js,strings.js,activity.json,depth.json}`, `labkit/models/spring.js`,
`seed-games/spring-street.json`, `labkit/core/lab.js`. Line numbers are `activity.js` unless another file is named.

Marks: **HAVE** (we have it, cited), **PARTIAL** (we have something close but weaker), **MISSING** (not there and no
reason in `depth.json`; `depth.json` `leftOut` is `[]`, so every MISSING below is also a rule break until it is built or
given a reason). Items marked *(sim)* are not in the guide's text but are on the reference's screen (the guide is
mostly screenshots whose callouts pdftotext flattened); verify them by eye before relying on them.

---

## 1. Reference A: masses-and-springs (4 screens)

### A1. Intro screen ("which variables affect the period")

| Item | Mark | Ours / note |
|---|---|---|
| Two mass-spring systems side by side | HAVE | `springs` of 2 on Intro, line 95; drawn at `geo.sx`, line 110 |
| Hang masses by drag | HAVE | shelf drag 176, drop on hook 194-197; also the per-spring mass `<select>` 347-350 |
| Labelled masses (50, 100, 250 g) | HAVE | `SHELF` 15-18 |
| Three mystery masses, same density so size hints at mass | HAVE | red/green/blue 19-21; `boxSize` grows with cube root of mass, line 47 |
| Spring constant per spring (ref 3-12 N/m) | HAVE | Stiffness slider 2-40 N/m, line 352 (wider range) |
| Spring thickness shows the constant | HAVE | wire width grows with k, `coil` line 42 |
| Measure the displacement (a ruler) | PARTIAL | ruler 244-253 with show toggle 394, but it is fixed in place; the ref's ruler is dragged to any spring or line. Panel readout "stretched X now; at rest Y" 419 is an extra |
| Natural length line | HAVE | 257, toggle 392 |
| Equilibrium (rest) position line | HAVE | 258, toggle 393 |
| Compare springs with different natural lengths (spring length control, effective k) | MISSING | `L0 = 0.3` fixed for both springs, line 12; no length control |
| Movable reference line | HAVE | marker line 230-235, drag 173/180, toggle 395 (pointer only: no keys or panel control, see accessibility) |
| Gravity: planets | HAVE | Earth, Moon, Mars, Jupiter, line 13; `spring.js:9` |
| Gravity: custom value | PARTIAL | custom 1-30 N/kg, line 387; cannot reach 0, which the guide suggests (g = 0 makes the displacement symmetric) |
| Gravity: Planet X (unknown g) | MISSING | no mystery planet |
| Damping | HAVE | Friction slider 0-100 %, line 390; `spring.js:18` (F = -c v, as the ref) |
| Play / pause | HAVE | 396-399; P key 205 |
| Step forward (ref 0.01 s) | PARTIAL | Step = 1/30 s, line 400 (coarser) |
| Slow motion | HAVE | 401, 0.25x at 142 |
| Stop the oscillation | HAVE | "Rest it" 356 (puts it at its rest line, still) and "Pull down 10 cm" 355 |
| Reset all | MISSING | `lab.reset` string exists in `labkit/core/lab.js:578` but no screen uses it |
| Mid-swing parameter change keeps state | HAVE | slider changes edit `sp.s` in place, 352 |

### A2. Vectors screen (free-body diagram, velocity, acceleration)

| Item | Mark | Ours / note |
|---|---|---|
| Gravity force arrow | HAVE | Forces screen, `forcesOf` 269-272, drawn 273-284 |
| Spring force arrow | HAVE | same |
| Net force arrow, or components (radio) | HAVE | total + components, each a checkbox, 362-365 (both at once is an extra) |
| Damping force arrow | HAVE | friction arrow (off by default, 96) |
| Velocity vector in real time | MISSING | none anywhere |
| Acceleration vector in real time | MISSING | none anywhere |
| Displacement vector (from the natural length) | MISSING | only the ruler and the numeric readout |
| Mass-equilibrium (centre of mass) line, the vectors' reference | MISSING | our rest line is at the spring's end, 258 |
| Compare two systems on this screen | MISSING | Forces mounts one spring (`two` only on Intro, 86/95) |
| Stop, pause, step | HAVE | as A1 |
| Movable line | HAVE | marker, as A1 |
| Values on the arrows | HAVE (extra) | "Show the values" 282/364 (the ref shows no numbers) |
| Gravity and damping controls on this screen | HAVE | shared panel, 384-390 |

### A3. Energy screen

| Item | Mark | Ours / note |
|---|---|---|
| Energy graph: kinetic, gravitational, elastic, thermal, total | HAVE | bars motion/spring/height/heat/total, 299-317; model `spring.js:52-57` |
| Legend | HAVE | bar labels 313 |
| Zoom the graph in/out | PARTIAL | auto-scale (`eScale`, 303, reset on change) and off-scale arrows 311-312, but no zoom buttons; the scale only resets on a change |
| Off-scale arrow | HAVE | 311-312 |
| Remove the heat | HAVE | "Clear the heat" 373 |
| Damping control | HAVE | 390 |
| Adjust mass (slider) | PARTIAL | 50/100/250 g select only (shelf masses, 93); the slider is Lab-only, 345 |
| Gravitational zero line (dashed, bottom of the mass) | HAVE | 294-298, drag 174/181, panel buttons 371-372 (keyboard-reachable: better than the ref) |
| Track displacement from the natural length | HAVE | ruler, natural line, readout |
| Spring constant on this screen | HAVE | 352 |
| Energy as numbers | HAVE (extra) | values toggle 314-316, joules |

### A4. Lab screen ("find the mystery mass or g on Planet X")

| Item | Mark | Ours / note |
|---|---|---|
| Show / hide the energy graph | MISSING | Lab draws no energy bars (`drawEnergy` only when `mode === 'energy'`, 237) |
| Stopwatch | HAVE | 327-332, tap or panel 377-380 |
| Period trace | PARTIAL | ours is a 6 s position-against-time trace, 159/320-326 (a different, arguably richer picture); the ref draws one full oscillation about the centre of oscillation, starting when it crosses that line |
| Measured period readout | HAVE (extra) | automatic, from crossings 151-156, shown 333-336 |
| Gravity control | HAVE | 384-387 |
| Planet X (find its g) | MISSING | |
| Mystery masses (different densities, so size misleads) | MISSING | Lab has one "any" mass, 93 |
| Mass by slider | HAVE | 20-300 g, 345 |
| Spring constant | HAVE | 352 |

---

## 2. Reference B: masses-and-springs-basics (3 screens, younger words)

### B1. Stretch screen

| Item | Mark | Ours / note |
|---|---|---|
| Spring strength control | HAVE | Stiffness, 352 |
| Measure the stretch | PARTIAL | fixed ruler, as A1 |
| Hang masses | HAVE | as A1 |
| Unstretched length and resting position lines | HAVE | 257-258 |
| Compare two systems | HAVE | Intro, two springs |
| Heavily damped so it settles (Hooke's law focus) | HAVE | friction default 0.1 (94) plus "Rest it" 356 |
| Younger vocabulary | HAVE | stiffness, natural length, rest line, "Spring's pull" (strings.js 20, 32, 46-47) |

### B2. Bounce screen

| Item | Mark | Ours / note |
|---|---|---|
| Undamped bouncing | HAVE | friction slider to 0, 390 |
| Stop oscillation | HAVE | Rest it |
| Measure the period | HAVE | Lab stopwatch and period readout |
| Mystery masses while bouncing | MISSING | mystery crates only on Intro; Lab has none |
| Compare two bouncing springs *(sim)* | MISSING | Lab has one spring |
| Pause, step 0.01 s | PARTIAL | step 1/30 s |
| Movable line | HAVE | marker |
| Gravity / planets | HAVE | |

### B3. Lab screen

| Item | Mark | Ours / note |
|---|---|---|
| Adjust mass | HAVE | 345 |
| Gravity, Planet X | PARTIAL | gravity yes; Planet X missing |
| Period trace | PARTIAL | as A4 |
| Velocity and acceleration arrows | MISSING | |
| Centre-of-oscillation line | MISSING | |

---

## 3. Reference C: hookes-law (3 screens)

### C1. Intro screen (applied force, spring force, displacement)

| Item | Mark | Ours / note |
|---|---|---|
| Drag a hand/pincer to apply a force (stretch and compress) | MISSING | our only pull is gravity plus a held drag (`S.hold`, which zeroes speed; no force is shown for the hand) |
| Applied force slider / readout | MISSING | |
| Applied force arrow | PARTIAL | the weight arrow plays that role when hanging; no hand force arrow |
| Spring force arrow | HAVE | 269-284 (Forces screen) |
| Displacement arrow | MISSING | |
| Values on arrows | HAVE | 282 |
| Equilibrium (unstretched) position | HAVE | natural line 257 |
| Spring constant control | HAVE | 352 |
| Compress as well as stretch | PARTIAL | can be held up to 20 cm above the natural length (`spring.js:60`), but there is no force readout for it |
| Compare two springs at once with arrows | PARTIAL | two springs on Intro, but arrows only on the one-spring Forces screen |

### C2. Systems screen (series and parallel)

| Item | Mark | Ours / note |
|---|---|---|
| Two springs in series | MISSING | |
| Two springs in parallel | MISSING | |
| Each spring's constant | PARTIAL | single springs only |
| Thickness changes with the constant | HAVE | 42 |
| Effective (equivalent) spring constant | MISSING | |
| Total vs component spring forces | MISSING | |
| Applied force / displacement controls | MISSING | |

### C3. Energy screen (energy stored in the spring)

| Item | Mark | Ours / note |
|---|---|---|
| Energy stored in the spring | HAVE | spring bar, 1/2 k y^2, `spring.js:54` |
| Energy plot (energy against displacement, the parabola) | MISSING | |
| Force plot (force against displacement, slope k) | MISSING | the core Hooke's law picture |
| Work as the area under the force plot *(sim)* | MISSING | |
| Show the equilibrium position | HAVE | natural/rest lines |
| Control the displacement (slider) | PARTIAL | "Pull down 10 cm" 355 and arrow keys 208; no displacement slider and gravity cannot be turned off |
| Track the displacement | HAVE | ruler, readout 419 |
| Values | HAVE | energy values 314 |

---

## 4. Learning goals and grades

Reference grades (from the page JSON `lowGradeLevel`/`highGradeLevel`): masses-and-springs **High school - University**;
masses-and-springs-basics **Elementary - Middle school**; hookes-law **High school - University**.
Ours: `activity.json` grades **6-8**; the plan's table (section 7a) says **6-12**, with 9-12 depth in step 8. Standards:
MS-PS2-2, MS-PS3-1, MS-PS3-2, MS-PS3-5.

| Reference goal | Covered? |
|---|---|
| A: factors that affect the period | Yes: our goal 5 (mass, stiffness); no explicit "gravity and amplitude do not change it" (a good above-parity point) |
| A: find g on Planet X | **No** (no Planet X, no goal, no challenge) |
| A: design an experiment for an unknown mass | Yes: goal 2, "Mystery crate" challenge |
| A: velocity and acceleration vectors through the bounce | **No** |
| A: how the free-body diagram changes through the bounce | Partly: Forces screen and "Balanced"; no goal names it |
| A: conservation of mechanical energy with thermal | Yes: goal 4, "Where did it go?" |
| B: natural length and equilibrium in own words | Partly (goal 1 names the rest position, not the natural length) |
| B: mass, spring strength and stretch | Yes: goals 2-3 |
| B: mystery-mass experiment | Yes |
| B: a method to measure the period | Yes: goal 5, stopwatch |
| B: factors that affect the period | Yes |
| B: compare Planet X to benchmarks | **No** |
| B: velocity and acceleration | **No** |
| C: applied force, spring force, k, displacement, energy | Partly: no applied force, no force/energy plots |
| C: series and parallel, effective k | **No** |
| C: how stored energy changes with k and displacement | Partly: the bar shows it; no goal, plot or challenge |

Grade gaps: the basics ref reaches elementary (grades 3-5; 3-PS2-2 "a pattern can predict future motion" fits a bouncing
period); the two full refs are high school (HS-PS2-1, HS-PS3-1, HS-PS3-2). We cover only 6-8.

---

## 5. Challenge / game screen

None of the three references has a game screen. Their guides list sample challenge prompts instead. Ours: 8 challenges
(LEVELS, 464-490) with Check, Hint and stars (`labkit/core/lab.js:341-375`).

| Ref prompt | Ours |
|---|---|
| Describe natural length and equilibrium | "At rest" (hang, 465) touches it |
| All the ways to increase the stretch at rest | none |
| Applied force against displacement | "Measure the stiffness" (488) is the inverse; no force/stretch data set |
| What the period is; a way to measure it | "One-second bounce" (486) |
| Controlled experiment: which variable changes the period | none |
| Heavier mass with a shorter period than a lighter one | none |
| Sketch forces at points in the bounce | "Balanced" (480) only at rest |
| Predict velocity and acceleration | none |
| Where each energy rises, falls, peaks, is zero | none ("Where did it go?" is about heat) |
| Estimate speed or position from the energy graph | none |
| Mystery mass / g on Planet X | "Mystery crate" (472); no Planet X |
| (C) doubling k at a fixed force halves the stretch | none |
| (C) series vs parallel | none |
| (C) how k changes the energy and force plots | none |

Also: the plan (section 0) says challenges use the shared help modes (Guided / On my own); the Lab shell has only Check
and Hint (`labkit/core/lab.js:350-368`). Each challenge is one fixed setup: no new numbers on a retry.

## 6. Our extras (the references do not have these)

- Mars as a planet; stiffness range 2-40 N/m; gravity readout in N/kg (strings.js 63).
- Force values in newtons on the arrows; a friction arrow; a key to the colours (287).
- Energy values in joules; the height zero line moved by buttons (keyboard-reachable) as well as by drag.
- Automatic measured period (no stopwatch needed), plus a stopwatch; a position-against-time trace with a seconds scale.
- A live text readout per spring (stretch now, rest stretch; hidden for mystery crates), 419.
- Full keyboard play on the bench (1/2, arrows, Shift for 10 cm, Space, P), 202-210; screen-reader announcements.
- Read aloud of each screen, goal, hint and Check message; 8 challenges with stars; lessons (chapter, lock); Hub and
  progress; "Pull down 10 cm" and "Rest it" for exact set-ups.

## 7. To be above parity (prioritised)

1. **Velocity and acceleration arrows** on Forces (and an option on Lab), drawn from the centre of mass, with a
   centre-of-oscillation line. In two refs' goals. **S**
2. **Planet X**: a sixth gravity choice with a hidden g, plus a challenge "Find g on Planet X" (answer box, ±5 %). **S**
3. **Mystery masses on Lab** with different densities (size misleads), and a challenge that needs the period or the
   stretch to find one. **S**
4. **Displacement arrow** (from the natural length) and a **mass-equilibrium line** toggle; allow custom gravity down to
   0 so the bounce becomes symmetric (the guide's own idea). **S**
5. **Two springs on Forces and Lab** (compare arrows and periods side by side). **M**
6. **Energy bars on Lab** as a toggle; **zoom buttons** on the energy graph; **mass slider** on Energy. **S**
7. **A Stretch-and-squash screen (Hooke's law)**: a hand pulls or pushes a horizontal spring with no gravity; applied
   force and displacement sliders (each also by keys); applied force, spring force and displacement arrows with values;
   compress and stretch; live **force-against-stretch** and **energy-against-stretch** plots with the current point and
   the area under the force line shaded as stored energy. **L**
8. **A Spring teams screen**: two springs in series or side by side (parallel), each with its own stiffness, the team's
   stiffness worked out, the force in each spring and the total. **L**
9. **A data table and graph on Lab** (above parity): record mass and stretch (or mass and period), plot them, fit a line
   and read k from its slope; export as a worksheet. **M**
10. **Natural length control** (short / long spring, same wire) to show a longer spring is softer. **M**
11. **Movable ruler** (drag to any spring), and **keyboard/panel control of the marker line** (today pointer-only). **S**
12. **Reset** on every screen (shell-wide: `lab.reset` is already a string). **S**
13. **Step size 0.01 s** option alongside 1/30 s. **S**
14. **New challenges** (each from a ref prompt; at least six): "Three ways to stretch it further"; "Heavier but faster"
    (heavier mass, shorter period); "Fair test" (change one thing, see if the period changes: amplitude and gravity do
    not); "Where is it fastest?" (tap the position of top speed, using the motion bar); "Arrows mid-bounce" (pick the
    velocity and acceleration arrows at the top, middle, bottom); "Double the stiffness" (predict the stretch at a fixed
    force); "Planet X"; "Team of springs" (series vs parallel k); "Energy at the bottom" (spring energy greatest, motion
    zero). **M**
15. **Help modes** Guided / On my own in the Lab shell, so challenges match every other Oomba activity (plan section 0).
    **M** (shell-wide)
16. **New numbers on retry** for mystery masses, Planet X and hidden-k challenges (seeded per student). **S**
17. **Grades**: 9-12 depth (HS-PS2-1, HS-PS3-1, HS-PS3-2) via screens 7-8 and a quantitative mode; a younger "Bounce
    patterns" lesson for 3-5 (3-PS2-2). Update `activity.json` grades and standards then. **M**
18. **Accessibility**: a "Describe now" button that reads the forces and energies as sentences (the canvas bars and
    arrows have no text equivalent today); announce the period when it is first measured. **S**
19. **depth.json**: list every item above that is built and give `leftOut` reasons for anything not built (today
    `leftOut` is `[]` while Hooke's-law screens, Planet X and the vectors are absent). **S**

## Tally

MISSING 26, PARTIAL 15 (counted over the tables in sections 1-3).
