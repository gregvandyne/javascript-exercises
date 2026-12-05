# Density Dock: depth parity plan (internal)

Activity: **Density Dock** (`labkit/activities/density-dock/`), science (physical science, chemistry shelf),
planned grades 5-8. Setting: Oomba's harbor dock (plan 2b: "a harbor for density and buoyancy"): crates, a test tank
on the pier, a dock scale and a customs office.
Reference: `density` (teacher guide May 2023, sim 1.2.12).
Internal planning note: the reference's name appears here only as the checklist source (plan section 7).

Sources: **[guide]** teacher guide (`ref/density.txt`); **[page]** public page JSON; **[walk]** our knowledge of the
running reference, to confirm on the live walk-through before review.

Boundary with Buoyancy Bay: Density Dock owns mass, volume, density, displacement as a way to measure volume, and
float-or-sink as a test of density against water. Forces, apparent weight and other fluids' effect on force belong to
Buoyancy Bay. (A float-or-sink item in other liquids is here only as a density comparison, with no force arrows.)

---

## 1. The reference, screen by screen (checklist)

Three screens: Intro, Compare, Mystery.

### Screen 1: Intro

- [ ] One block or two blocks side by side [guide: "COMPARE two blocks at the same time"]
- [ ] A material menu for each block [guide: "MODIFY the blocks' material"]; list [walk, to confirm]: wood, brick,
      aluminum, ice and others, plus Custom [guide: "including a custom option"]
- [ ] Mass slider [guide]
- [ ] Volume slider [guide]
- [ ] For a named material, changing mass changes volume (and vice versa) to keep the density; Custom makes them
      independent [guide: complex controls]
- [ ] A pool of water to drop blocks in; blocks float or sink [guide]
- [ ] A volume scale on the pool to read the water level and so the displaced volume [guide: "MEASURE the displaced
      volume"]
- [ ] A density readout: a number line with a marker for each block's density [guide: "OBSERVE the blocks' density
      value"]
- [ ] Labeled reference materials on the density readout that are not in the material menu (for example titanium), to
      build blocks to match [guide: "BUILD blocks with the density indicated on the marks"; model simplifications]
- [ ] Water's density deliberately not marked on the readout [guide]
- [ ] Blocks are draggable, in and out of the pool [walk]
- [ ] Mass shown on each block [walk]
- [ ] Volume in liters or cubic decimeters (a preference) [guide]
- [ ] Reset all (also recovers a block lost off-screen) [guide]

### Screen 2: Compare

- [ ] Same mass, same volume, same density: a choice of three sets [guide]
- [ ] Four blocks in each set [guide: "Compare the similarities and differences of four blocks"]
- [ ] A slider for the shared quantity (mass, volume or density) [guide: "MODIFY the density and the extensive
      properties"]
- [ ] Block color darkens as the value grows [guide: model simplifications]
- [ ] The pool: see which blocks float or sink [guide]
- [ ] In the same-mass set, one block has water's density and hangs neutrally [guide: insights]
- [ ] Pool volume scale [walk]
- [ ] Mass labels on the blocks [walk]
- [ ] Reset all [walk]

### Screen 3: Mystery

- [ ] Several fixed sets of mystery blocks plus a Random set [guide: "CHOOSE which set of blocks to explore"]
- [ ] Random: reset for new blocks [guide]
- [ ] Lettered unknown blocks [walk]
- [ ] A scale to measure a block's mass [guide: "MEASURE the block's mass"]
- [ ] The pool with its volume scale, to measure volume by displacement (the block must be fully under) [guide:
      insights]
- [ ] A density table of known materials to compare with [guide: "COMPARE the density of the block to identify its
      material"]; table contents [walk, to confirm], about a dozen materials (e.g. styrofoam, wood, ice, human,
      water, brick, glass, aluminum, titanium, iron or steel, copper, lead, gold, platinum, mercury)
- [ ] The table can be shown or hidden [walk]
- [ ] Reset all [walk]

### Whole sim

- [ ] Volume units preference [guide]; translations [guide]; pan and zoom [guide]; links on or off [guide]
- [ ] Screen order and first screen by link [guide]
- [ ] Sound [walk]

Reference item count: **3 screens; 34 checklist items** (Intro 14, Compare 9, Mystery 8, whole sim 3).

---

## 2. Learning goals and grades

Reference page [page]:
- Description: why some materials like wood float and others do not; blocks of different materials with a custom
  option; mass and volume; sink or float in water; a detective screen comparing densities with a table.
- Learning goals (5): describe how density relates to mass and volume; explain how objects of similar mass can have
  different volumes and the reverse; explain why changing mass or volume does not change density (intensive
  property); measure volume by the fluid displaced; identify an unknown material by its density and a table.
- Grade levels: Elementary School, Middle School, University (lowGradeLevel 0, highGradeLevel 3; High School is not
  in its category list).
- Topics (keywords): volume, mass, density, Archimedes' principle. Subjects: physics, biology, chemistry, earth and
  space.
- Alignment list: many Common Core math standards (ASN URLs, not decoded offline).

**Our grades: 5-8** (all in the K-8 wave). Grade 5 uses the dock and tank with whole liters and the table; grades 6-8
use the graph, decimals and units.

**Our standards (real ids):**
- NGSS: `5-PS1-3` (identify materials by their properties, measured), `MS-PS1-2` (characteristic properties such as
  density identify substances), `5-PS1-1` (matter of particles too small to see: the "squeeze the same particles"
  item that explains why density is a property of the material).
- Common Core math: `5.MD.C.5` (volume of rectangular prisms, l x w x h), `6.G.A.2` (volume with fractional edges),
  `6.RP.A.2` and `6.RP.A.3` (unit rate: mass per liter), `7.RP.A.2` (proportional relationship: the mass-volume line
  through the origin, slope = density), `6.EE.C.9` (two variables: mass depends on volume).

Our sample learning goals:
1. Measure an object's mass with a scale and its volume with a ruler or by the water it pushes aside, and find its
   density.
2. Explain why a big and a small piece of the same material have the same density.
3. Predict whether an object floats or sinks in water from its density, and test it.
4. Show that two objects can have the same mass but different volumes, or the same volume but different masses.
5. Identify an unknown material by measuring its density and comparing with a table.
6. Read density as the slope of a mass-volume graph (grades 7-8).

---

## 3. The reference's challenge screen

None. The reference has no game; the Mystery screen is its only task, and it is unscored (no levels, no checking: the
student compares with the table). Its guide lists eight challenge prompts for teachers to use [guide], e.g. "build a
block with the same density as titanium; is there only one answer?".

---

## 4. To be above parity

| # | What we add | Why | Size |
|---|---|---|---|
| A1 | **A scored Challenge flow** (14 challenges) where the reference has none; the guide's prompts become checked challenges | the biggest single gap | M |
| A2 | **Mass-volume graph**: every crate a point, each material a line through zero whose steepness is its density; water's line shown on request | 7.RP.A.2; the reference has a number line only | M |
| A3 | **Cut it** tool: saw a crate in half; mass and volume halve, density stays; pieces float or sink the same | goal 2 (intensive property) shown, not told | S |
| A4 | **Measure three ways**: a ruler on regular crates (l x w x h), the tank's water level, and an overflow spout that pours into a measuring cup; irregular objects (a rock, an anchor, a toy boat, a shell) only work by displacement | the reference measures by displacement only, blocks only | M |
| A5 | **Dock scale** on every screen (not just Mystery), reading in g or kg | measuring mass is half of density | S |
| A6 | **Layered liquids column**: pour honey, corn syrup, dish soap, water, oil, rubbing alcohol; they stack by density; drop objects and see where each one stops | a second fluid idea for grade 5-8, without forces | M |
| A7 | **Units**: g/cm3, kg/L and kg/m3 switchable; mL and cm3 equal shown | the reference has liters or dm3 only | S |
| A8 | **Particles view**: zoom into a crate: same atoms packed tighter (denser) or looser; same material, more crate = more particles, same packing | links density to the particle model (5-PS1-1) | M |
| A9 | **Customs log** (Mystery): a data table you fill (mass, volume, density) per crate, with a calculator; the log can be copied and sent with the lesson | the reference expects paper | S |
| A10 | **Water is not marked** on the readout at first, as in the reference, but a challenge asks students to find it; once found it is unlocked on the readout | keeps the reference's design reason and builds on it | S |
| A11 | Bigger material list: 16 solids, 6 liquids, everyday objects (apple, candle, egg, coin, ice cube) | the reference has a handful | S |
| A12 | **Salt the water**: stir in salt to raise the water's density from 1.00 to 1.20 kg/L; an egg rises | a classic class demo, absent in the reference | S |
| A13 | Accessibility: every drag has keys (Tab to a crate, Enter to pick up, arrows to move, Enter to drop in the tank or on the scale); the scene is described ("the brick crate sank; the water rose from 50.0 to 52.0 L"); sound for the scale settling; colors never carry meaning alone (each crate is lettered and patterned) | the reference's same-color-darker cue fails for some color vision | M |
| A14 | Teacher use: chapters ("measure", "compare", "identify"); the Mystery set chosen by the teacher with a seed so the whole class has the same crates; a matching worksheet | the reference's random set differs per student | S |

---

## 5. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "the-pier",
      "items": [
        "one crate or two crates",
        "a material for each crate: cork, foam, pine, oak, ice, candle wax, rubber, plastic, brick, glass, aluminum, iron, copper, silver, lead and gold, or your own",
        "a mass slider and a volume slider",
        "for a real material, change the mass and the volume follows; your own material changes each alone",
        "drop a crate in the test tank: it floats or sinks",
        "the tank's water level in liters, to read the volume pushed aside",
        "a density line with a marker for each crate",
        "names on the density line for materials not in the list, to build a crate to match",
        "water's density left off the line until you find it",
        "drag crates in and out of the tank, by pointer or keys",
        "each crate's mass on its label",
        "the dock scale",
        "a ruler for each crate's sides",
        "cut a crate in half",
        "units: kg and g; liters, mL or cm3; kg/L, g/cm3 or kg/m3",
        "start again"
      ]
    },
    {
      "id": "matched-sets",
      "items": [
        "four crates with the same mass",
        "four crates with the same volume",
        "four crates with the same density",
        "a slider for the shared amount",
        "each crate darker as its value grows, and lettered",
        "the tank: which float and which sink",
        "a crate that stays where you leave it under water",
        "the tank's water level",
        "each crate's mass, volume and density on its label"
      ]
    },
    {
      "id": "graph",
      "items": [
        "each crate a point on a mass-volume graph",
        "each material's line through zero",
        "the steeper the line, the denser the material",
        "water's line, to show or hide",
        "above water's line sinks, below it floats",
        "the points in a table you can copy"
      ]
    },
    {
      "id": "layers",
      "items": [
        "pour honey, syrup, dish soap, water, oil and rubbing alcohol",
        "the liquids settle in layers by density",
        "drop an object: it stops at the layer it is denser than",
        "salt the water and watch an egg rise",
        "each liquid's density"
      ]
    },
    {
      "id": "zoom-in",
      "items": [
        "the particles inside a crate",
        "tightly packed for a dense material, loosely for a light one",
        "a bigger crate of the same material has more particles, packed the same"
      ]
    },
    {
      "id": "customs",
      "items": [
        "sets of unlabeled crates and objects, and a new random set",
        "a teacher-chosen set the whole class shares",
        "lettered unknowns, crates and odd shapes",
        "the dock scale for mass",
        "the tank and an overflow cup for volume",
        "a ruler for crates",
        "the density table, to show or hide",
        "a log of mass, volume and density, with a calculator",
        "name the material and check it",
        "start again"
      ]
    }
  ],
  "leftOut": []
}
```

(`leftOut` is empty: every reference item is covered. The reference's pool-level reading in dm3 is covered by the
units item.)

---

## 6. Model outline: `labkit/models/density.js` (shared with Buoyancy Bay through `fluids.js`)

Pure, no drawing:
- `MATERIALS`: id, density kg/L, color, pattern, category (solid / liquid / object). Values: cork 0.24, foam 0.05
  (expanded polystyrene; shown as 0.05), pine 0.5, oak 0.75, ice 0.92, wax 0.90, rubber 1.10, plastic (PVC) 1.40,
  brick 2.0, glass 2.5, aluminum 2.70, titanium 4.5, iron 7.87, copper 8.96, silver 10.5, lead 11.34, gold 19.3,
  platinum 21.45; liquids alcohol 0.79, oil 0.92, water 1.00, dish soap 1.06, corn syrup 1.38, honey 1.42;
  objects apple 0.80, egg 1.03, rock 2.6, coin 8.9.
- `density(m, V)`, `massOf(rho, V)`, `volumeOf(rho, m)`; `linked(material, change)` for the slider rule.
- `floats(rhoObj, rhoFluid)`: 'floats' | 'sinks' | 'hangs' (within 0.5 %); `fractionUnder = min(1, rhoObj/rhoFluid)`.
- `tankLevel(water L, objects)`: water level plus the volume under the surface (floating: m/rhoFluid; sunk: V);
  the reading is only the full volume when the object is fully under (the reference's insight, kept).
- `overflow(tankFull, objects)`: the volume poured into the cup.
- `cut(crate)`: two crates with half mass, half volume, same density.
- `layers(pours)`: sorted stack, each layer's top and bottom; `restsAt(rhoObj, layers)`.
- `saltWater(gramsSalt, liters)`: density of the brine (linear fit, capped at 1.20 kg/L).
- `units`: kg/L <-> g/cm3 <-> kg/m3; L <-> mL <-> cm3 <-> dm3.
- `mysterySet(seed, n)`: n unknowns with materials chosen so no two are within 5 % of each other's density, sizes from
  0.5 to 10 L.
- `graphPoints(crates)`; `materialLine(rho)`.

Known cases: a 2 L brick crate weighs 4.0 kg; an oak crate of 4 L floats with 75 % under; a 5 L aluminum crate in a tank
at 50.0 L reads 55.0 L; a pine crate of 6 L reads 53.0 L (3 kg of water pushed aside).

---

## 7. Challenge ideas (14)

1. **Weigh and measure** (the-pier): find the density of the brick crate with the scale and the tank.
2. **Same stuff, new size** (the-pier): make a pine crate twice as big; what happens to its density? (multiple choice
   plus the readout).
3. **Match the mark** (the-pier): build your own crate with titanium's density (more than one answer is right).
4. **Find water's density** (the-pier): make your own crate that stays where you leave it under water; enter its
   density.
5. **Float or sink?** (the-pier): predict for six materials, then test.
6. **Same mass, different size** (matched-sets): order the four crates by volume.
7. **Odd one out** (matched-sets): in the same-volume set, which one floats, and why?
8. **Read the line** (graph): which line is copper's? Find the density from the slope.
9. **Cut in half** (the-pier): predict mass, volume and density of each half.
10. **Rock volume** (customs): the rock has no straight sides: find its volume with the overflow cup.
11. **Layer it** (layers): pour the liquids so an ice cube stops between oil and water.
12. **Float the egg** (layers): salt the water just enough for the egg to float.
13. **Customs case 1** (customs): identify three crates with the log and the table.
14. **Customs case 2** (customs): identify two odd-shaped objects (only displacement works).
15. Extra: **Particles** (zoom-in): which crate has its particles packed tighter?
16. Extra: **Unit swap**: a density in kg/L written in g/cm3 and kg/m3.

---

## 8. Summary

- Reference: 3 screens, 34 checklist items, no challenge screen (Mystery is an unscored task).
- Ours: 6 screens, 49 depth items, 14 challenges + 2 extras, all in the K-8 wave.
- Coverage map: ref Intro -> `the-pier`; ref Compare -> `matched-sets`; ref Mystery -> `customs`. Nothing left out.
- Top 5 above parity: a scored Challenge flow (the reference has none); the mass-volume graph with density as slope;
  measuring three ways (ruler, tank level, overflow cup) with irregular objects; cut-in-half and the particle zoom for
  "density is a property of the material"; the layered liquids column with salting the water.
