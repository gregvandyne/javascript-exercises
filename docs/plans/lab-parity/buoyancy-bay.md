# Buoyancy Bay: depth parity plan (internal)

Activity: **Buoyancy Bay** (`labkit/activities/buoyancy-bay/`), physics, planned grades 6-12. Setting: the harbor's
bay (plan 2b), with a test basin on the quay, buoys, a dive bottle, a cargo boat and a small submarine.
References (both): `buoyancy` (teacher guide July 2026, sim 1.2.14; 5 screens) and `buoyancy-basics` (teacher guide
July 2024, sim 1.2.13; 2 screens, a subset of the first with a density slider).
Internal planning note: the references' names appear here only as the checklist source (plan section 7).

Sources: **[guide]** teacher guides (`ref/buoyancy.txt`, `ref/buoyancy-basics.txt`); **[page]** public page JSON;
**[walk]** our knowledge of the running references, to confirm on the live walk-through before review.
**[B]** = in the basics reference, **[F]** = in the full one, **[B+F]** = both.

Boundary with Density Dock: Density Dock owns mass, volume and density and float-or-sink in water as a density test.
Buoyancy Bay owns the forces: weight, buoyant force, contact force, apparent weight, Archimedes' principle, other
fluids, gravity, shape, and the bottle and boat.

---

## 1. The references, screen by screen (checklist)

Union of screens: Compare [B+F], Explore [B+F, different sliders], Lab [F], Shapes [F], Applications: bottle and
boat [F].

### Screen 1: Compare [B+F]

- [ ] Scenario: same mass, same volume, same density [guide]
- [ ] Two blocks, A and B (start as wood and brick) [guide: complex controls]
- [ ] A slider for the shared quantity [guide: "MODIFY the value of the shared parameter"]
- [ ] Once changed, the blocks turn a blue-to-yellow shade by density (light = low); the slider back does not restore
      wood and brick, only Reset [guide]
- [ ] Fluid in the pool can be changed [guide: "CHANGE the fluid in the pool"]; fluids [walk, to confirm]: gasoline,
      oil, water, seawater, honey, mercury (13.59 kg/L [guide B]), and a custom density
- [ ] Two movable scales, one outside the pool and one on its floor, reading weight in newtons [guide: "MEASURE the
      block's weight out and inside the pool. The scales are movable."]
- [ ] Force arrows: gravity, buoyancy, contact [guide: forces; contact named; gravity walk]
- [ ] Force values on the arrows [walk]
- [ ] Mass values on the blocks [walk]
- [ ] Depth lines, to describe how a block floats or sinks [guide: "DESCRIBE how a block floats/sinks using the depth
      lines reference"]
- [ ] Pool volume readout in liters [walk]
- [ ] Blocks stack; the contact force of one block on another counted only in the pool [guide: model simplifications]
- [ ] % submerged readout (can be hidden by a preference) [guide: percentSubmergedVisible]
- [ ] Reset all [guide]

### Screen 2: Explore [B+F]

- [ ] One block or two blocks [guide: "ADD a second block for comparison"]
- [ ] Material menu [guide]; list [walk, to confirm]: styrofoam, wood, ice, brick, aluminum, plus custom
- [ ] [F] Mass and volume sliders [guide]
- [ ] [B] Density and volume sliders; moving density switches the material to custom and the block to gray [guide]
- [ ] [B] Block density at most 10 kg/L (below mercury's) [guide]
- [ ] Fluid choice (as Compare) [guide: "a pool with different fluids"]
- [ ] Force arrows, switched on and off, with a zoom (scale) control [guide: "ACTIVATE the vectors of the forces and
      adjust their zoom level"]
- [ ] Force values [guide: "PERFORM deeper analysis by displaying the values"]
- [ ] % submerged of each block [guide]
- [ ] [F] A density readout comparing each block (and the fluid) [guide: "COMPARE the density and % submerged"]
- [ ] Scales, pool volume, depth lines as on Compare [walk]
- [ ] Reset all [walk]

### Screen 3: Lab [F]

- [ ] One block; material, mass and volume [guide]
- [ ] Fluid displaced: its volume and its weight, shown beside the buoyant force to compare [guide]
- [ ] Gravity control [guide: "EXPERIMENT with the value of the acceleration due to gravity"]; choices [walk, to
      confirm]: Moon, Earth, Jupiter, a mystery planet, custom
- [ ] Fluid choice [walk]
- [ ] Force arrows and values [walk]
- [ ] Scales [walk]
- [ ] Earth's g set between 9 and 10 m/s2 by link (default 9.8) [guide: gEarth]

### Screen 4: Shapes [F]

- [ ] Two objects of the same material but different shapes [guide]
- [ ] Shape choice [walk, to confirm]: block, ellipsoid, upright cylinder, lying cylinder, cone, upside-down cone, duck
- [ ] Material, height and width controls [guide]
- [ ] Density and % submerged of each [guide]
- [ ] Change the fluid's density [guide]
- [ ] Force values [guide]
- [ ] An info note that objects never rotate [guide]
- [ ] Force arrows, scales, depth lines [walk]

### Screen 5: Applications [F]

Bottle:
- [ ] A bottle with material inside: choose the material and its volume [guide]
- [ ] Mass and forces on the bottle [guide]
- [ ] Density of the system (bottle + contents) [guide]
- [ ] It can float, sink or stay at a depth (neutral buoyancy), the submarine idea [guide]
- [ ] Switch to the boat [guide]

Boat:
- [ ] An aluminum boat (2.7 kg/L) with a block inside [guide]
- [ ] Block material, mass and volume; denser materials here (e.g. silver, platinum) [guide]
- [ ] Boat volume choices [guide: "TRY with a different boat volume"]
- [ ] Forces on boat and block, with values and arrow zoom [guide]
- [ ] The boat can sink and fill with fluid; a drain button, or drag it out [guide]
- [ ] Fluid choice (a fluid denser than 2.7 kg/L floats even a flooded boat) [guide]
- [ ] Switch to the bottle [guide]

### Whole sims

- [ ] Volume in liters or dm3 [guide]; % submerged on or off [guide]; g for Earth 9-10 [guide]
- [ ] English (UK) uses "upthrust" [guide B]
- [ ] Sound, translations, pan and zoom, links, screen order [guide]
- [ ] Vertical forces only, no rotation; air not modeled; scale not affected by water pressure; contact force only
      meant at rest [guide: model simplifications]
- [ ] Needs WebGL [guide F]

Reference item count: **full: 5 screens, 58 checklist items** (Compare 14, Explore 12, Lab 7, Shapes 8,
Applications 12 = bottle 5 + boat 7, whole sim 5); **basics: 2 screens, 24 items** (Compare 14, Explore 10) plus
the shared whole-sim items. The union is the 58 above (basics adds 3 Explore items, counted in the 12).

---

## 2. Learning goals and grades

Reference pages [page]:
- Full: grade levels High School, University (lowGradeLevel 2, highGradeLevel 3). Goals (10): identify the variables
  that decide sink or float; predict sink or float; describe the forces on a fully or partly submerged object;
  predict the apparent weight of a submerged object of known mass and volume; relate the buoyant force to the weight
  of the liquid displaced (Archimedes' principle); relate the buoyant force to the object's density relative to the
  fluid; compare objects of different shapes with the same volume; control whether an object floats, sinks or stays
  at depth; the basic principle of a submarine; calculate the weight a boat can carry.
  Keywords: motion, volume, buoyancy, force, mass, density, balance, fluids, balanced force, Archimedes' principle.
- Basics: grade levels Middle School, High School (lowGradeLevel 1, highGradeLevel 2). Goals (4): variables for sink
  or float; predict sink or float; describe the forces on a submerged object; describe apparent weight.
  Keywords: motion, buoyancy, force, equilibrium, density, fluids, balanced force, Archimedes' principle.

**Our grades: 6-12.** Decision 3: the K-8 wave ships every reference screen at grade 6-8 depth (words, arrows,
readouts, whole-number values); step 8 adds the formula items (F = rho V g worked through, pressure P = rho g h,
max load solved, stability).

**Our standards (real ids):**
- NGSS: `MS-PS2-2` (motion depends on the sum of the forces and the mass: balanced at rest, unbalanced rises or
  sinks), `HS-PS2-1` (net force and acceleration: the object speeding up as it rises), `MS-ETS1-1` and `MS-ETS1-3`
  (design and test: the boat and the submarine), `HS-ETS1-2` (break a design problem into smaller ones: the cargo
  boat, step 8).
- Common Core math: `7.RP.A.2` (buoyant force proportional to the volume under), `7.EE.B.4` (solve for the cargo that
  sinks the boat), `8.F.B.4` (the buoyant-force-against-depth graph: a line then flat), `HSA-CED.A.4` (rearrange
  F = rho V g for any quantity), `HSN-Q.A.1` (units: kg/L, N, m/s2).

Our sample learning goals:
1. Name the forces on an object in a liquid and show that they balance when it floats at rest.
2. Predict whether an object floats or sinks from its density and the liquid's, and how much of it sits under.
3. Measure the buoyant force as the difference between an object's weight in air and in the liquid.
4. Show that the buoyant force equals the weight of the liquid pushed aside (Archimedes' principle).
5. Explain why shape does not change the buoyant force on an object that is fully under, but does change how a boat
   floats.
6. Make an object float, sink or hover at a depth by changing what is inside it, as a submarine does.
7. Work out the most cargo a boat can carry before it sinks (9-12: by calculation).
8. Explain the buoyant force from water pressure growing with depth (9-12: P = rho g h).

---

## 3. The references' challenge screens

None. Neither reference has a game or scored screen. Their guides give challenge prompts for teachers [guide]: find
every variable that decides sinking; the crucial condition; % submerged against densities; an experiment on apparent
weight against % submerged; variables for the buoyant force; describe Archimedes' principle; the effect of shape;
the bottle amount for neutral buoyancy; how a submarine works; the forces in a boat with a block; the boat's maximum
load and the silver block it matches; a boat that carries a 2 L platinum block.

---

## 4. To be above parity

| # | What we add | Why | Size |
|---|---|---|---|
| A1 | **A scored Challenge flow** (16 challenges), where both references have none; each guide prompt becomes a checked challenge | the biggest gap | M |
| A2 | **Hanging spring scale** beside the floor scale: hang an object, lower it in, read the apparent weight continuously, also for floating objects | fixes the misconception the guide reports (pushing a floating block onto the floor scale) | S |
| A3 | **Dunk graph**: buoyant force and apparent weight against how deep the object is lowered; a straight rise then flat once fully under; points copied to a table | the guide's "design an experiment on apparent weight vs % submerged" done for them, 8.F.B.4 | M |
| A4 | **Pressure screen**: a pressure gauge on a probe you lower; arrows of water pressure on every face of a crate, longer at the bottom; their difference is the buoyant force; depth in m and pressure in kPa | the references leave pressure out entirely; this is the "why" of buoyancy | M |
| A5 | **Net force arrow** and motion: the sum of the forces drawn, the object speeding up as it rises or sinks, with drag so it settles; speed readout | MS-PS2-2 explicitly; the references show forces at rest | S |
| A6 | **Submarine dive**: ballast tanks you pump water into and air out of, a depth gauge and a target depth band to hold; in addition to the bottle | the guide's submarine goal made a task | M |
| A7 | **Load lines** on the cargo boat: marks for fresh water and sea water; the boat rides higher in sea water; a crane to add cargo crates of any material | real harbor science, links to Density Dock | S |
| A8 | **Max load readout** after the student has computed it (unlocked by the challenge), and a cargo "sinks at" marker | the guide's boat task, checked | S |
| A9 | **Air is a fluid too**: a balloon screen: helium, hot air and plain air balloons; buoyant force in air (1.2 g/L); hot air density by temperature | the references do not model air [guide] | M |
| A10 | **Stability** (step 8): shapes and boats can tip; the center of mass and the center of buoyancy marked; a top-heavy load capsizes | the references are vertical-only, no torque [guide] | L |
| A11 | **Icebergs**: ice in fresh and sea water; how much is under (about 89-92 %) | a classic, absent from the references | S |
| A12 | **Fluid builder**: any fluid density 0.5-15 kg/L by slider, plus unlabeled "mystery liquids" to identify by a floating object of known density | more than a fixed menu | S |
| A13 | Wider gravity: Moon, Mars, Earth, Jupiter, a mystery planet and custom; float/sink does not change with g but forces do, and a challenge proves it | the references' Lab only | S |
| A14 | Accessibility: keys for every drag (pick up, lower step by step, drop); live words ("the oak crate floats with 3/4 under; buoyant force 29.4 N up, weight 29.4 N down"); arrows labeled with names, not color alone; reduced motion settles at once; works without WebGL (2D canvas) | the references need WebGL and are not described | M |
| A15 | Teacher use: chapters per screen, a predict-observe-explain prompt before each drop, a seeded mystery set for the class, a matching worksheet | references need link options | S |

---

## 5. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "pairs",
      "items": [
        "two crates with the same mass, the same volume or the same density",
        "a slider for the shared amount",
        "crates shaded by density once changed, and lettered",
        "the basin's liquid: petrol, oil, fresh water, sea water, honey, mercury or your own",
        "a floor scale outside the basin and one on its bottom, both movable, in newtons",
        "a hanging spring scale to lower a crate in",
        "arrows for weight, the buoyant push and the contact push, each on or off",
        "each force's value",
        "each crate's mass",
        "depth marks on the basin wall",
        "the basin's liquid level in liters",
        "stack one crate on another; the push between them shown in the liquid",
        "the part under the surface, as a percent",
        "start again"
      ]
    },
    {
      "id": "open-water",
      "items": [
        "one crate or two",
        "a material for each: foam, cork, pine, oak, ice, wax, rubber, brick, aluminum, iron or your own",
        "set mass and volume, or set density and volume",
        "moving density makes it your own material, shown plain gray",
        "the basin's liquid, any listed or any density by a slider",
        "force arrows on or off, with a size zoom",
        "each force's value",
        "the net force arrow, and the crate speeding up or slowing as it rises or sinks",
        "the part under the surface, as a percent",
        "a density line with each crate and the liquid",
        "both scales, the spring scale, the depth marks and the liquid level",
        "icebergs: ice in fresh and in sea water",
        "start again"
      ]
    },
    {
      "id": "overflow",
      "items": [
        "one crate: material, mass and volume",
        "an overflow spout into a cup on its own scale",
        "the volume and the weight of the liquid pushed aside",
        "the buoyant push beside it, always equal",
        "gravity: Moon, Mars, Earth, Jupiter, a mystery planet or your own",
        "Earth's gravity as 9.8 or rounded to 10",
        "the basin's liquid",
        "force arrows and values",
        "the dunk graph: buoyant push and apparent weight against depth, with a table to copy"
      ]
    },
    {
      "id": "shapes",
      "items": [
        "two objects of one material with different shapes",
        "shapes: box, ball, egg shape, standing tube, lying tube, cone, upside-down cone, bowl and a toy duck",
        "height and width for each, with the volume shown",
        "the material",
        "each object's density and the part under the surface",
        "the liquid's density",
        "force arrows and values",
        "a note that they stay upright, with the tipping view to turn on"
      ]
    },
    {
      "id": "dive",
      "items": [
        "a bottle with a fill you choose and how much",
        "the bottle and fill's mass, volume and density together",
        "forces on the bottle",
        "float, sink, or hover at a depth",
        "a small submarine with ballast tanks: pump water in, blow it out",
        "a depth gauge and a target depth to hold"
      ]
    },
    {
      "id": "cargo",
      "items": [
        "an aluminum boat carrying a crate",
        "the crate's material, including silver, lead, gold and platinum, its mass and its volume",
        "three boat sizes",
        "forces on the boat and on the crate, with values and a zoom",
        "the boat floods and sinks when overloaded; pump it out or lift it out",
        "the basin's liquid; a dense enough liquid floats even a flooded boat",
        "load lines for fresh water and sea water",
        "a crane to add cargo crates",
        "the most cargo it can carry, once you have worked it out"
      ]
    },
    {
      "id": "pressure",
      "items": [
        "a pressure probe to lower, with a gauge in kilopascals",
        "pressure growing with depth, the same in every direction",
        "pressure arrows on each face of a crate",
        "the push up from below minus the push down from above is the buoyant push",
        "pressure in different liquids",
        "the formula worked through with your numbers (grades 9-12)"
      ]
    },
    {
      "id": "sky",
      "items": [
        "air is a fluid: a helium balloon, a hot air balloon and a party balloon of plain air",
        "the air's buoyant push on each",
        "heat the hot air balloon: its air gets lighter and it rises",
        "add a load until it stops rising"
      ]
    }
  ],
  "leftOut": [
    {
      "item": "a 3D view needing WebGL",
      "why": "the basin is drawn in 2D with depth shading so it runs on every Chromebook; nothing the references measure needs 3D"
    },
    {
      "item": "the gEarth link option between 9 and 10 m/s2 for every value",
      "why": "covered by a choice of 9.8 or 10 for Earth, plus any custom gravity on the overflow screen"
    }
  ]
}
```

Step 8 (9-12) items: the pressure screen's formula item, the tipping view (A10), max load solved by algebra, the dunk
graph's slope as rho g. The K-8 wave ships the other items on every screen.

---

## 6. Model outline: `labkit/models/fluids.js` (uses `density.js` MATERIALS)

Pure, no drawing; SI units with volumes in liters at the edge (1 L = 0.001 m3).
- `FLUIDS`: petrol 0.74, oil 0.92, fresh water 1.00, sea water 1.025, honey 1.42, mercury 13.59, air 0.0012,
  plus custom; `GRAVITY`: moon 1.62, mars 3.71, earth 9.8, jupiter 24.79, mystery (seeded 5-15), custom.
- `weight(m, g)`; `buoyant(rhoFluid, Vunder, g)` (N; V in m3); `apparent(m, Vunder, rhoFluid, g)` = weight - buoyant.
- `restUnder(rhoObj, V, rhoFluid)`: volume under at rest = min(V, rhoObj V / rhoFluid); `fractionUnder`.
- `shapeSection(shape, w, h)`: volume and the submerged volume as a function of the waterline depth for box, ball,
  ellipsoid, cylinder (both ways), cone (both ways), bowl (open: fills when the rim goes under), duck (tabulated);
  `waterlineFor(shape, rhoObj, rhoFluid)` by bisection.
- `step(body, dt)`: vertical motion with weight, buoyancy, contact (floor, other crate) and linear + quadratic drag;
  settles to rest; reports `net` and `speed`. Stacked bodies: contact force solved from rest equilibrium in the
  liquid only (the references' rule, kept and stated).
- `scaleReading(bodies, scale)`: floor scales read contact force; the spring scale reads the tension = apparent weight.
- `basinLevel(liquidL, bodies)`; `overflow(...)` volume and weight in the cup (= buoyant force, exactly).
- `pressure(rhoFluid, depth, g, P0 = 101.3 kPa, gauge)`; `faceForces(box, waterline)`; their net = buoyant (test).
- `system(bottle, fill)`: total mass, volume, density; `ballast(sub, litersWater)`.
- `boat(size, cargo, fluid)`: displacement curve, freeboard, floods when the waterline passes the rim; `maxLoad(size,
  rhoFluid) = rhoFluid V_hull_outer - m_boat`; load-line depths for fresh and sea water.
- `balloon(kind, volume, airTempC, load)`: air density from temperature (ideal gas, 1.204 kg/m3 at 20 C), lift.
- `stability(shape, load)` (step 8): center of mass, center of buoyancy, metacentric height sign for a box hull.
- `mysteryLiquid(seed)`.

Known cases (test): a 1 L, 2.0 kg brick in water: weight 19.6 N, buoyant 9.8 N, apparent 9.8 N. A 4 L oak crate
(0.75) floats 3 L under. Ice in sea water: 0.92 / 1.025 = 89.8 % under. Buoyant force on the bottle at neutral
buoyancy equals its weight. Face-force difference equals rho V g within 1e-9.

---

## 7. Challenge ideas (16 + extras)

1. **Which one floats?** (pairs): same mass: predict which crate floats, then test.
2. **Same density, same fate** (pairs): change the shared density until both sink; what decides it?
3. **Weight in the water** (pairs): read the brick's weight outside and on the basin floor; type the buoyant force.
4. **Spring scale** (pairs): lower the pine crate on the spring scale until it reads 0; what fraction is under?
5. **Three-quarters under** (open-water): set a crate's density so it floats exactly 3/4 under in fresh water.
6. **Honey float** (open-water): find a material that sinks in water but floats in honey.
7. **Balanced** (open-water): match the arrows: drag the buoyant arrow to the right length for a floating crate.
8. **Equal weights** (overflow): show the cup's weight equals the buoyant push for three materials.
9. **Moon test** (overflow): does a crate that floats on Earth float on the Moon? Predict, then test.
10. **Dunk graph** (overflow): from the graph, find the depth where the crate is fully under.
11. **Shape doesn't matter** (shapes): make a ball and a box of the same volume fully under; compare their buoyant
    pushes.
12. **Most afloat** (shapes): which shape of foam rides highest? (all the same fraction: explain).
13. **Hover** (dive): fill the bottle so it hovers mid-basin.
14. **Hold the depth** (dive): steer the submarine to the 4 m band and keep it there 5 seconds.
15. **Max cargo** (cargo): find the heaviest silver crate the medium boat carries in fresh water; then in sea water.
16. **Platinum run** (cargo): set up a boat and liquid so the boat carries a 2 L platinum crate.
17. Extra: **Pressure push** (pressure): read the gauge at 1 m and 2 m; how much more push on the bottom face?
18. Extra: **Lift off** (sky): heat the hot air balloon until it carries the basket.
19. Extra: **Mystery liquid** (open-water): find the liquid's density with a crate of known density.

---

## 8. Summary

- References: full 5 screens / 58 items; basics 2 screens / 24 items (a subset plus the density slider). Neither has a
  challenge screen.
- Ours: 8 screens, 69 depth items, 16 challenges + 3 extras. Every reference screen ships in the K-8 wave; formula
  depth and tipping in step 8.
- Coverage map: Compare -> `pairs`; Explore (both versions: mass/volume and density/volume) -> `open-water`;
  Lab -> `overflow`; Shapes -> `shapes`; Applications bottle -> `dive`, boat -> `cargo`. New: `pressure`, `sky`.
- Top 5 above parity: a scored Challenge flow (none in either reference); the hanging spring scale and dunk graph
  (apparent weight measured properly and graphed); the pressure screen explaining why buoyancy exists; the
  submarine with ballast tanks and a depth target, and the cargo boat with load lines and a crane; air as a fluid
  (balloons), plus net force and motion arrows, and (step 8) tipping and stability.
