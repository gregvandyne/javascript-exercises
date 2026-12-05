# Depth parity: Energy Workshop (planned, not built) vs energy-forms-and-changes

Internal checklist (plan section 7: never shipped). The plan's row (section 7a): "Energy Workshop | energy forms and
transfer, heat | 3-8", listed under Chemistry. Nothing is built: no `labkit/activities/energy-workshop/`, no model, no
seed. Every reference item below is **TO PLAN**; the "Our item" column says where it lands in the proposed depth.json
(section 6). *(sim)* marks an item on the reference's screen that the guide's flattened text does not spell out (the guide
is mostly annotated screenshots): verify by eye before building. Nothing here copies their layout, names or wording.

Reusable pieces already in the repo: `labkit/models/phases.js` (specific heats, latent heat, a heating curve, used by
Phase Station), the Lab kit's bar drawing (Spring Street's energy bars) and its shell (screens, challenges, read aloud).

---

## 1. Reference screens and items

### R1. Intro screen ("heating and cooling iron, brick, water and olive oil adds or removes energy; energy moves between objects")

| Reference item | Status | Our item (screen) |
|---|---|---|
| Two blocks (iron, brick) | TO PLAN | blocks of metal, stone (and wood, extra) on `warm` |
| Two beakers (water, olive oil) | TO PLAN | a pot of water and a pot of cooking oil on `warm` |
| Stack blocks and beakers on the stands | TO PLAN | stack, put a block in a pot |
| Two heater/cooler stands, each a heat-or-cool slider | TO PLAN | two hot-and-cold plates, slider and buttons |
| Link the heaters so they heat/cool together | TO PLAN | "move together" toggle |
| Thermometers dragged onto objects; a coloured marker shows which object is read | TO PLAN | thermometers that snap to an object and name it in words |
| Thermometer to 300 °C, ticks every 50 °C | TO PLAN | 0-300 °C, plus a °F option (extra) |
| Energy symbols (chunks) on/off | TO PLAN | energy dots |
| Chunks only into/out of the air when it makes sense | TO PLAN | dots drift to the air when an object is far above room temperature |
| Cooling stops near water's freezing point | TO PLAN | kept (cold plate is ice-cooled), with ice as an extra on `lab` |
| Boiling water shows steam; it never boils away | TO PLAN | steam, the pot never empties (leftOut reason) |
| Brick and iron same size, different mass, so brick warms ~20 % faster | TO PLAN | "same size" default; "same mass" switch (extra) |
| Heat flows between touching objects at different temperatures | TO PLAN | heat moves from hot to cold where they touch; arrows (extra) |
| Play / pause / step *(sim)* | TO PLAN | pause, step |
| Normal / fast speed *(sim)* | TO PLAN | normal, fast |
| Reset all *(sim)* | TO PLAN | reset |

### R2. Systems screen ("build your own system with energy sources, changers and users; track how energy flows and changes")

| Reference item | Status | Our item (screen) |
|---|---|---|
| Choose an energy source | TO PLAN | a source shelf on `chains` |
| Source: running water from a tap *(sim)* | TO PLAN | water wheel stream |
| Source: the sun, with clouds to adjust *(sim)* | TO PLAN | sunshine with a clouds slider |
| Source: a kettle on a burner (steam) *(sim)* | TO PLAN | steam kettle with a flame slider |
| Source: a person pedalling, fed food (chemical energy) *(sim)* | TO PLAN | a rider who tires and eats a snack |
| Adjust the rate of energy production | TO PLAN | a strength slider on every source |
| Choose a changer | TO PLAN | a changer shelf |
| Changer: generator (motion to electrical) *(sim)* | TO PLAN | generator |
| Changer: solar panel (light to electrical) *(sim)* | TO PLAN | solar panel |
| Choose a user | TO PLAN | a user shelf |
| User: old-style bulb, efficient bulb (compare them, per the guide's prompt) | TO PLAN | glowing-wire bulb and LED bulb |
| User: water heater *(sim)* | TO PLAN | a pot heater |
| User: fan *(sim)* | TO PLAN | fan |
| Energy symbols showing each form and where it goes | TO PLAN | energy dots coloured by form, with a key |
| Incompatible parts (guide prompt: "are some sources and changers incompatible?") | TO PLAN | sun into a generator does nothing, with a spoken reason |
| Efficiency not modelled (guide) | TO PLAN | above parity: we show where the heat goes and an efficiency meter |
| Pause / step / speed / reset *(sim)* | TO PLAN | as R1 |

### R3. Challenge / game screen

The reference has **no game screen**. Its guide's sample prompts: predict what happens when an object is heated or
cooled; heat brick and iron together, which holds more energy; build a system and describe the energy's path; how one
form changes into another; are some sources and changers incompatible; which bulb is more efficient. Section 7 turns all
of them into challenges and adds more.

---

## 2. Reference learning goals and grades

Grades (page JSON): **Elementary - University**. Keywords: Conservation of Energy, Energy Systems, Energy Transfer,
Energy Conversion, Heat Conduction. Subjects: Physics, Work/Energy/Power, Heat and Thermo, Chemistry.

| Reference goal | Our plan covers it with |
|---|---|
| Predict how energy flows when objects are heated or cooled, or touch at different temperatures | `warm`: contact heat flow, arrows, thermometers; challenges 1, 3, 4 |
| Describe the forms of energy, with everyday examples | `chains` and `story`: forms named and coloured; challenge 8 |
| Describe how energy changes from one form into another | `chains`; challenges 5, 9 |
| Explain conservation of energy in real systems | energy dots never vanish; a total-energy counter (extra); challenge 6 |
| Design a system with sources, changers and users | `chains`; challenges 5, 7 |
| Tell the energy story of real systems | `story` screen (extra) |

Our grades: **3-8** (plan). Proposed standards (all real NGSS ids, to check in content review):
- 4-PS3-2 (energy moves by sound, light, heat, electric current), 4-PS3-4 (design a device that converts energy),
  4-ESS3-1 (energy from natural resources), 5-PS3-1 (energy in food came from the sun: the rider).
- MS-PS3-3 (design a device that keeps heat in or out), MS-PS3-4 (energy, type of matter, mass and temperature
  change), MS-PS3-5 (energy transferred when motion energy changes), MS-PS1-4 (adding or removing thermal energy and
  particle motion, temperature, state).
- Note: NGSS grade 3 has no energy standard; grade 3 work is the same activity at its simplest (no numbers). Either keep
  "3-8" with that note in the content review, or say "4-8".

---

## 3. What we will have that the reference does not (planned extras)

- A third screen, `story`, for telling an energy story of a real scene, and a fourth, `lab`, with numbers for grades 6-8
  (joules, specific heat, a temperature-against-time graph, mass, insulation, ice).
- Heat-flow arrows between touching objects; a "same size / same mass" switch; °C and °F.
- An efficiency meter and a "where did the energy go" bar for each chain; the heat to the air always shown.
- Wood and a foam pad (insulators); more sources (wind, battery) and users (speaker, toaster).
- Everything by keyboard; read aloud; a "Describe now" sentence of where the energy is; challenges with stars; lessons.

## 4. Things the reference lacks that a teacher will ask for (above parity)

- Quantitative heat: Q = m c ΔT in joules for 6-8, with a graph (MS-PS3-4).
- Insulation design (MS-PS3-3): keep a pot hot or a block cold.
- Particle view (MS-PS1-4): particles jiggle faster as an object warms (reuse Phase Station's look).
- Energy in food from the sun (5-PS3-1): the rider's snack traces back to sunlight on the `story` screen.

---

## 5. Model outline: `labkit/models/energy.js` (pure, tested in `tests/unit/labkit-models.test.js`)

**Materials** (SI, rounded): metal/iron c 450 J/(kg·K), ρ 7870; stone/brick c 840, ρ 1900; wood c 1700, ρ 600; water
c 4180, ρ 1000, boils at 100 °C (latent 2.26 MJ/kg, from `phases.js`); cooking oil c 1970, ρ 910. Blocks and pots share
one volume by default (so stone warms faster than metal, like the reference); "same mass" sets each to 1 kg.

**Objects**: `{ id, material, mass, Q }` where Q is thermal energy above 0 °C; `T = Q / (m c)` until boiling, then T
stays at 100 and extra energy counts as steam made (`boiled` joules). Ice extra (on `lab` only): Q below 0 includes
melting at 0 °C (latent 334 kJ/kg, `phases.js`).

**Heat flow** each step (small dt, like `spring.js`):
- Plate to the object on it: `P = power × slider` (slider -1..1; cooling stops when the object reaches 0 °C, the
  reference's ice rule).
- Between touching objects: `P = h × A × (T1 - T2)` (one contact constant; a foam pad cuts h tenfold).
- To the room: `P = h_air × A × (T - 20)`; the room is large, its temperature fixed (leftOut reason).
- Energy is exact: every joule leaving one place arrives in another (a `room` and `plates` ledger), so the test can
  check the total.

**Energy dots**: a view of Q, one dot per fixed amount (e.g. 10 kJ), only drawn, never used for numbers; a dot moves
along the path its joules take. Same idea in the chains.

**Chains**: `source -> changer -> user`, each a function of the input rate (W):
- sources: stream (flow slider → motion), sun (clouds slider → light), kettle (flame slider → heat → steam motion),
  rider (motion; stored food energy drains, a snack refills it), wind (extra), battery (extra: chemical → electrical,
  drains).
- changers: generator (motion → electrical, 80 % plus heat), solar panel (light → electrical, 20 % plus heat); a wrong
  input gives 0 and a reason key (`'needsMotion'`, `'needsLight'`).
- users: glowing-wire bulb (electrical → 10 % light, 90 % heat), LED bulb (40 % light, 60 % heat), pot heater
  (electrical → heat → water temperature via the object model), fan (motion + heat), speaker (sound + heat).
- `flow(chain, dt)` returns `{ forms: { motion, light, electrical, heat, sound, chemical }, toAir, used, efficiency }`;
  inputs = outputs every step.

**Tests**: 1 kg water heated by 4180 J warms 1 °C; two equal blocks at 80 and 20 °C meet at 50; total energy constant
over 10 000 steps; boiling holds 100 °C; cooling never below 0 °C without ice; LED efficiency greater than the old
bulb's; sun into a generator gives 0.

---

## 6. Proposed `labkit/activities/energy-workshop/depth.json` (our own words)

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "warm",
      "items": [
        "a metal block, a stone block and a wooden block",
        "a pot of water and a pot of cooking oil",
        "two hot-and-cold plates, each with a slider and buttons",
        "move both plates together",
        "stack blocks, and put a block in a pot",
        "heat moves from the hotter object to the cooler one where they touch",
        "heat-flow arrows between touching objects",
        "three thermometers that name the object they read",
        "°C or °F",
        "energy dots that show each object's heat energy, on or off",
        "energy dots leaving to the air from hot objects",
        "steam when the water boils; the water never boils away",
        "the cold plate stops at the freezing point of water",
        "same size or same mass",
        "pause, step, normal and fast",
        "reset"
      ]
    },
    {
      "id": "chains",
      "items": [
        "a source, a changer and a user to pick, each from a shelf",
        "sources: a stream, sunshine with clouds, a steam kettle, a rider who eats a snack, wind, a battery",
        "a strength slider on every source",
        "changers: a generator and a solar panel",
        "users: an old glowing-wire bulb, an LED bulb, a pot heater, a fan, a speaker",
        "energy dots coloured by form: motion, light, electrical, heat, sound, chemical",
        "a key to the colours",
        "heat to the air at every step",
        "parts that do not fit together say why",
        "an efficiency meter: how much reached the job",
        "a bar of where the energy went",
        "pause, step, normal and fast",
        "reset"
      ]
    },
    {
      "id": "story",
      "items": [
        "everyday scenes: toast, a bike ride, a solar calculator, a campfire, a wind-up toy",
        "energy form cards to drag into the order the energy goes",
        "the story read back as sentences",
        "the sun at the start of food and fuel stories"
      ]
    },
    {
      "id": "lab",
      "items": [
        "one plate and one object, any material and any mass",
        "the energy added in joules",
        "the temperature against time graph, several runs kept to compare",
        "how much energy to warm it 1 °C, worked out",
        "an ice cube that melts at 0 °C",
        "a foam pad to slow heat down",
        "particles that jiggle faster as it warms",
        "a stopwatch"
      ]
    }
  ],
  "leftOut": [
    { "item": "boiling all the water away", "why": "the volume change of boiling is not a goal here; Phase Station covers boiling and changes of state" },
    { "item": "the room's air warming up", "why": "the room is far bigger than the objects, so its temperature stays put; the heat sent to it is still counted" },
    { "item": "exact joules from the energy dots", "why": "the dots are a picture with large steps; the Lab screen gives joules" }
  ]
}
```

## 7. Challenge ideas (12; the plan needs at least six)

1. **Which warms first?** Heat the metal and the stone on linked plates for 20 s: predict, then check which is hotter
   (the stone, with the same size). `warm`
2. **Boil it.** Bring the water to boiling and keep it boiling for 5 s (steam shows). `warm`
3. **Meet in the middle.** Put the hot metal block in the cool water: pick the temperature they end at from three
   choices, then watch. `warm`
4. **Cool it fast.** Get the hot stone below 40 °C as fast as you can using what is on the bench (a cold pot beats air).
   `warm`
5. **Light it with the sun.** Build a chain that lights a bulb from sunshine (sun, solar panel, bulb). `chains`
6. **Less waste.** Light a bulb so at least a third of the energy becomes light (LED, not the old bulb); the efficiency
   meter checks it. `chains`
7. **Keep the rider going.** Keep the fan turning for 30 s with the rider (feed the rider in time). `chains`
8. **Name the forms.** In the toast scene, put the cards in order: electrical, heat, (light). `story`
9. **Fix the chain.** A chain does not work (sun into a generator): swap one part so it does. `chains`
10. **How many joules?** Warm 1 kg of water by 10 °C; type the energy it took (about 41 800 J, ±5 %). `lab`, grades 6-8
11. **Keep it warm.** Keep the water above 60 °C for 60 s with the plate off (use the foam pad). `lab`, MS-PS3-3
12. **Mystery block.** A block of unknown material: heat it with a known amount of energy, read its temperature rise,
    and pick the material. `lab`
13. **Same mass, different stuff.** With "same mass" on, which needs more energy to warm 10 °C: water or oil? `lab`

## 8. Build notes for the wave that builds it

- Activity, never game; "Energy Workshop" is the working title (plan 7a).
- `activity.json`: models `["energy", "phases"]`; topics (own words): forms of energy, energy changes form, heat moves
  from hot to cold, temperature and heat, energy chains, saving energy; grades and standards as section 2; at least five
  topic tags and every grade in the seed's tags (plan 5a).
- The Lab kit needs: a draggable stack (blocks onto plates and into pots), a dot-flow renderer reused by both screens,
  and a small line graph (the `lab` screen; Spring Street's trace is the nearest existing piece).
- Builder and chat guidance (CLAUDE.md) is updated in the same PR that ships it.

## Tally

Reference items: 33 across R1-R2 (16 + 17), all TO PLAN (counted as MISSING for this activity); 0 PARTIAL.
