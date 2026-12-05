# Gas Garage: depth parity plan (5 Dec 2026)

Status: **planned, not built** (docs/plans/science-and-math-lab.md:299: "pressure, volume, temperature, particles;
diffusion", grades 6-12). No folder, model or seed exists yet (`grep -r gas-garage` finds only the plan row). So every
reference item below is **TO PLAN**. The "Our screen" column says where it goes in the proposal in section 6.

References: **gas-properties** (4 screens: Ideal, Explore, Energy, Diffusion), **gases-intro** (2 screens: Intro,
Laws; the guide calls the second "Ideal"), **diffusion** (1 screen). All three teacher guides and pages were read.
**[guide]** = the teacher guide's text; **[sim]** = what the simulation's screens show beyond the guide's callouts
(confirm on the walk-through, 2d).

Proposed Gas Garage screens (section 6): **1 Garage** (the box: pump, heat, squeeze, measure), **2 Gas laws** (hold one
thing steady, graph two), **3 Push and pull** (the wall does work), **4 Speeds** (speed and energy spreads),
**5 Mixing** (diffusion), plus **6 Workshop** (real-world: tyre, balloon, syringe, hot-air balloon). Screens 1-5 are parity;
6 and the graph and table tools are above it.

---

## 1. Reference screens, item by item (all TO PLAN)

### 1.1 gases-intro: Intro screen → our 1 Garage

| # | Item | Our screen | Note |
|---|---|---|---|
| GI1 | A box of gas particles, heavy and light kinds [guide] | Garage | Heavy 28 u (like N₂), light 4 u (like He), as in the reference model notes; ours named in our own words ("big slow ones", "small fast ones") with real masses shown. |
| GI2 | Pump particles in (a pump for each kind) [sim] | Garage | Drag the pump handle or press a button; keyboard. |
| GI3 | Add or remove particles 50 at a time or one by one (number steppers per kind) [guide] | Garage | Steppers with ±1 and ±50. |
| GI4 | Resize the box by dragging its side, no work done (particles redistribute, speeds unchanged; the sim pauses while you drag) [guide] | Garage | |
| GI5 | Count particle-wall hits (a hit counter with a timing window, start/stop/reset) [guide] | Garage | Our tool: "wall-hit counter" with 10/20/50/100 ps windows. |
| GI6 | Empty the box [guide] | Garage | |
| GI7 | Heat or cool (heater/cooler) [guide] | Garage | |
| GI8 | Thermometer (K, °C) [sim] | Garage | |
| GI9 | Pressure gauge, needle and number [sim] | Garage | |
| GI10 | A width ruler for the box [sim; gas-properties guide "VIEW container width"] | Garage | Volume shown too (ours: width × fixed depth × height, in nm³ and L). |
| GI11 | A stopwatch [sim] | Garage | Shared kit instrument. |
| GI12 | Particle-particle collisions on/off [sim] | Speeds (and Garage option) | |
| GI13 | Reset all [sim] | every screen | |

### 1.2 gases-intro: Laws screen → our 2 Gas laws

| # | Item | Our screen | Note |
|---|---|---|---|
| GL1 | Hold one quantity steady: nothing, volume, temperature, pressure (by changing volume), pressure (by changing temperature) [guide "HOLD a parameter constant"] | Gas laws | With the reference's refusals in our words ("can't keep the temperature with an empty box"). |
| GL2 | Pressure units: kPa or atm [guide "TOGGLE units"] | every screen | Add mmHg/psi above parity (tyres). |
| GL3 | Open the lid; particles escape through the gap [guide] | Garage, Gas laws | A sliding lid. |
| GL4 | Lid blows off at the gauge's maximum (unless already open past a crack) [guide] | Garage, Gas laws | |
| GL5 | Pause, step one frame [guide] | every screen | |
| GL6 | Pump particles [guide] | Gas laws | |
| GL7 | Optional noise on the gauge [guide, preference] | settings | "Realistic gauge" switch; off by default for young grades. |
| GL8 | Gauge reads 0 until the first wall hit; exact value from P = NkT/V otherwise [guide] | model | |
| GL9 | New particles come in at the gas's temperature (adding does not change T) [guide] | model | |
| GL10 | Below 0.5 K shows 0 K; motion slowly stops [guide] | model | |
| GL11 | Width, stopwatch, collision counter, heater, thermometer (as Intro) [sim] | Gas laws | |

### 1.3 gas-properties: Ideal screen → our 1 Garage + 2 Gas laws

Same as gases-intro's Intro and Laws combined: GP-I1 count wall hits, GP-I2 hold a parameter constant, GP-I3 pump,
GP-I4 resize without work, GP-I5 width ruler, GP-I6 heat/cool, GP-I7 empty, plus steppers, thermometer, gauge (units),
lid, stopwatch, pause/step, reset all [guide + sim]. All **TO PLAN** in Garage / Gas laws.

### 1.4 gas-properties: Explore screen → our 3 Push and pull

| # | Item | Our screen | Note |
|---|---|---|---|
| GE1 | Moving the wall does work: particles that hit a moving wall speed up (pushed in) or slow down (pulled out) [guide] | Push and pull | Elastic reflection off a moving wall, v' = 2u − v. |
| GE2 | Wall velocity arrow (on/off) [guide "VIEW wall velocity"] | Push and pull | |
| GE3 | Speed limit on pushing the wall in (so the lid does not always blow) [guide] | model | Ours: 800 pm/ps cap, said in words. |
| GE4 | Open the lid [guide] | Push and pull | |
| GE5 | Units toggle [guide] | every screen | |
| GE6 | Pause, step [guide] | every screen | |
| GE7 | Pump, steppers, heater, thermometer, gauge, width, stopwatch, collision counter [sim] | Push and pull | |
| GE8 | Compare temperature change from the wall on Ideal (none) vs Explore (some), and with wall speed [guide prompt] | Push and pull | A challenge (below). |

### 1.5 gas-properties: Energy screen → our 4 Speeds

| # | Item | Our screen | Note |
|---|---|---|---|
| GN1 | Average speed of each kind (m/s) [guide] | Speeds | |
| GN2 | Speed histogram, live [guide] | Speeds | |
| GN3 | Kinetic energy histogram, live [guide] | Speeds | |
| GN4 | Histograms per kind (heavy, light) and total [guide "SEE distributions of each species"] | Speeds | Toggle each. |
| GN5 | Zoom the histograms' y-axes (both together); x-axes fixed; refresh every 1 ps [guide] | Speeds | |
| GN6 | Add or remove particles 50 at a time or one by one [guide] | Speeds | |
| GN7 | Particle-particle collisions on or off [guide] | Speeds | Off: the shape never relaxes to the bell-like spread. |
| GN8 | Pump particles in at a chosen temperature ("injection temperature": match the box, or set) [guide] | Speeds | |
| GN9 | Heater, thermometer, gauge, pause/step [sim] | Speeds | |

### 1.6 gas-properties: Diffusion screen, and the diffusion sim → our 5 Mixing

| # | Item | Our screen | Note |
|---|---|---|---|
| GD1 | A box with a divider; two gases, one each side; remove or put back the divider [sim] | Mixing | |
| GD2 | Each side: number of particles [guide] | Mixing | |
| GD3 | Each side: particle mass [guide] | Mixing | |
| GD4 | Each side: particle radius [guide] | Mixing | Bigger radius → shorter mean free path → slower mixing. |
| GD5 | Each side: starting temperature [guide] | Mixing | |
| GD6 | Track the number of particles of each kind on each side [guide] | Mixing | |
| GD7 | Track the average temperature on each side [guide] | Mixing | |
| GD8 | Centre-of-mass marker for each kind [diffusion guide] | Mixing | |
| GD9 | Particle flow-rate arrows across the middle (time-averaged over 300 ps) [guide] | Mixing | |
| GD10 | A scale bar (1 nm) [sim] | Mixing | |
| GD11 | Stopwatch, to measure the diffusion rate [guide "MEASURE diffusion rate"] | Mixing | |
| GD12 | Hold the arrow buttons to change values fast [diffusion guide, student use] | Mixing | Our steppers repeat on hold and take keys. |
| GD13 | Pause, step, reset all [sim] | Mixing | |
| GD14 | Explain how two gases mix; when it reaches equilibrium (centre of mass + flow arrows) [guide] | Mixing | |

**Count:** Intro 13 + Laws 11 + Explore 8 + Energy 9 + Diffusion 14 = **55 reference items** (the Ideal screen adds none
beyond Intro and Laws). All TO PLAN: **55 MISSING, 0 PARTIAL**, since nothing is built. About **40** distinct items once
shared ones (heater, gauge, pause, reset and so on) are merged.

---

## 2. Learning goals and grades (from the pages)

**gases-intro**: grades **Elementary, Middle School**. Topics: Pressure, Temperature, Volume, Ideal Gas Law. Goals:
describe the particles' behaviour; relate P, V, T and N; wall hits and pressure; temperature and particle speed.

**gas-properties**: grades **High School, University**. Topics: PV Work, Ideal Gas Law, Diffusion, Kinetic Molecular
Theory, Maxwell-Boltzmann Distribution. Goals: how changing one of P, V, N, T changes the others; wall hits and
pressure; temperature and speed; speeds at equilibrium from relative masses; when P-V work is done on or by a gas; how two
gases mix; design an experiment on the rate of diffusion.

**diffusion**: grades **Middle School, High School, University**. Topics: Gas, Thermodynamics, Diffusion. Goals: how two
gases mix; design an experiment on what affects the rate of diffusion.

**Plan's grades 6-12** miss the Elementary part of gases-intro (grades 3-5) and University depth. Proposal: **grades
5-12**, with grade 5 on Garage (5-PS1-1: gas is particles too small to see; inflating a balloon), and the
distribution and work ideas at 9-12 (step 8 of the plan).

**Proposed standards (real ids):**
- **5-PS1-1**: matter is made of particles too small to be seen (air inflating a balloon or tyre).
- **MS-PS1-4**: adding or removing thermal energy changes particle motion, temperature and state (a gas's part of it).
- **MS-PS3-4**: energy transferred, type and mass of matter, and temperature change (heating different gases).
- **HS-PS3-1**: a computational model of energy change (work by the wall + heat = change in particle energy).
- **HS-PS3-2**: energy at the macroscopic scale as particle motion (temperature is average kinetic energy).
- **HS-PS3-4**: two parts at different temperatures come to a uniform temperature (Mixing's two sides).
- **HSA-CED.A.4**: rearrange a formula (PV = NkT solved for any one quantity), for the Gas laws calculator.

**Proposed about (ours, written fresh):**
- Topics: Gas particles and pressure; Pressure, volume and temperature; How many particles; Gas laws; Pushing a wall does
  work; Speeds and energies of particles; Light and heavy gases; How gases mix.
- Goals:
  1. Explain pressure as particles hitting the walls, and predict how more particles, more heat or less room change it.
  2. Hold one quantity steady and find how the other two change together, from a graph you make.
  3. Use PV = NkT to predict a pressure, volume or temperature, then test it.
  4. Explain why pushing a wall in warms a gas and letting it out cools it.
  5. Describe the spread of particle speeds, and explain why light particles are faster than heavy ones at the same temperature.
  6. Design an experiment to find what makes two gases mix faster.

---

## 3. Challenge/game parts in the references

None of the three has a scored game; the guides give prompts only: wall hits and pressure; design an experiment on two
gas properties; relate P, V, T, N; compare wall effects on Ideal vs Explore and with wall speed; describe the speed
distribution and which kind is faster, and what changes with collisions off; explain how two gases mix; what the flow
arrows mean; design a diffusion-rate experiment. Every one becomes a scored challenge below (section 7), plus more.

---

## 4. What we would have that the references do not (planned extras)

- **Live graphs and a data table** on Gas laws: P against V, P against T, V against T, P against N, with "record a point"
  and a best-fit line or curve, copyable (the shared kit table). The references have no graphs on the law screens.
- **A worked PV = NkT panel** that fills in the numbers as you change things, and a "predict first" switch.
- **Real-world Workshop screen**: a bike tyre on a hot road, a syringe with a finger on the end, a balloon in the
  freezer, a hot-air balloon (fewer particles inside when heated with the top open), a scuba tank. **Above parity.**
- **Mean free path** shown: one particle's path traced, with the average distance between hits read out (Mixing).
- **Graham's law readout**: rate ratio √(m₂/m₁), checked against the measured flow.
- **Time to half-mixed**, measured automatically.
- **Speeds tied to temperature**: "average energy = 3/2 kT" (or kT in the 2D model, said plainly) on Speeds; light and
  heavy share one average energy, not one average speed.
- **An insulated or thermostat switch** on Push and pull.
- **Challenges with stars**, Guided / On my own, read aloud, 13 languages, phones and the Hub (all Oomba activities).
- Accessibility the references only partly have: every drag has keys; the gauge speaks on change; reduced motion shows
  a still frame plus numbers; a sonified hit counter (a click per wall hit, off by default).

---

## 5. To be above parity: prioritized build list

1. **Model `labkit/models/gas.js`** with tests (section 8). **L**
2. **Garage screen** (GI1-GI13): box, two pumps, steppers, heater, thermometer, gauge (units), width ruler, hit counter, stopwatch, empty, lid, reset, pause/step. **L**
3. **Gas laws screen** (GL1-GL11) with hold-constant, plus the live graph and data table and the PV = NkT panel. **M**
4. **Mixing screen** (GD1-GD14) with counts, side temperatures, centre of mass, flow arrows, scale, stopwatch, divider; plus mixing-vs-time graph and auto "half-mixed" time. **M**
5. **Speeds screen** (GN1-GN9): histograms (speed, energy; per kind and total; zoom), average speeds, injection temperature, collisions switch. **M**
6. **Push and pull screen** (GE1-GE8): moving-wall work, wall velocity arrow, insulated/thermostat switch, an energy ledger (work in, heat in, change in particle energy). **M**
7. **Challenges** (10+, section 7). **M**
8. **Workshop screen** (real-world). **M**
9. **Accessibility pass** (keys for pump/wall/lid/divider, spoken gauge, reduced-motion stills, high contrast). **S-M**
10. **Translations** (13 languages). **M**

---

## 6. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words.",
  "screens": [
    {
      "id": "garage",
      "items": [
        "a box of gas particles: big slow ones and small fast ones, with their real masses",
        "a pump for each kind: drag the handle, or press to add",
        "add or take away particles one at a time or fifty at a time",
        "empty the box",
        "drag the box's side to make it wider or narrower, without pushing on the gas",
        "a ruler for the box's width, and its volume",
        "a heater and cooler",
        "a thermometer, in kelvin or °C",
        "a pressure gauge with a needle and a number, in kPa or atm",
        "a wall-hit counter with a timing window",
        "a stopwatch",
        "a lid that slides open; particles escape through the gap",
        "too much pressure blows the lid off",
        "particles bump into each other, or pass through each other",
        "pause and step",
        "reset"
      ]
    },
    {
      "id": "laws",
      "items": [
        "keep one thing steady: nothing, the volume, the temperature, or the pressure (by moving the wall or by heating)",
        "a note when something can't be kept steady, and why",
        "a live graph of any two of pressure, volume, temperature and number of particles",
        "record a point, and a best-fit line or curve through the points",
        "a data table you can copy",
        "PV = NkT with today's numbers filled in",
        "predict first, then run",
        "pressure units: kPa, atm, mmHg, psi",
        "everything on the Garage screen"
      ]
    },
    {
      "id": "push",
      "items": [
        "push the wall in and the gas warms; pull it out and the gas cools",
        "an arrow for how fast the wall moves",
        "a top speed for pushing, so the lid holds",
        "a sealed box or a box held at one temperature",
        "the energy the wall gave or took, the heat in or out, and the gas's energy change",
        "the lid, the gauge, the thermometer and the ruler"
      ]
    },
    {
      "id": "speeds",
      "items": [
        "a live bar chart of particle speeds",
        "a live bar chart of particle energies",
        "show big, small or all particles on the charts",
        "zoom the charts",
        "the average speed of each kind, in m/s",
        "the average energy of each kind: the same at one temperature",
        "pump particles in at the box's temperature or at a temperature you choose",
        "collisions between particles on or off",
        "add or take away particles one or fifty at a time"
      ]
    },
    {
      "id": "mixing",
      "items": [
        "a box with a divider: one gas on each side",
        "take the divider out or put it back",
        "each side: how many particles, how heavy, how big, how hot",
        "how many of each kind are on each side",
        "the average temperature of each side",
        "a marker at the middle of each gas",
        "arrows for how many particles cross the middle each way",
        "a scale bar",
        "a stopwatch",
        "a graph of how mixed it is over time, and the time to half-mixed",
        "one particle's path traced, and the average distance between its bumps",
        "how many times faster the light gas spreads, worked out from the masses"
      ]
    },
    {
      "id": "workshop",
      "items": [
        "a bike tyre on a cold morning and a hot road",
        "a syringe with a finger on the end",
        "a balloon in the freezer",
        "a hot-air balloon with an open top",
        "the same gauge and thermometer as the other screens"
      ]
    }
  ],
  "leftOut": [
    { "item": "a gas that sticks together or turns liquid", "why": "this activity is about gases that never condense; Phase Station's Pressure screen covers attraction and condensing" },
    { "item": "a three-dimensional box", "why": "the box is drawn flat with a fixed depth and height, so the volume follows the width; the numbers use the real depth" },
    { "item": "real atoms' sizes for the two kinds", "why": "their masses are real; their sizes are chosen so the two kinds are easy to tell apart, and Mixing lets you set any size" }
  ]
}
```

---

## 7. Challenge ideas (12)

1. **Hits make pressure** (Garage): double the wall hits in 20 ps without changing the temperature. (Add particles or narrow the box.)
2. **Half the room** (Gas laws, T steady): halve the volume; type the new pressure before you look (≈ 2×).
3. **Warm and wide** (Gas laws, P steady): heat from 300 K to 450 K; how much wider is the box? (1.5×)
4. **Heat only** (Gas laws, V steady): reach 200 kPa by heating alone; read the temperature.
5. **Twice the particles** (Gas laws, V and T steady): double the pressure by pumping.
6. **Keep the lid on** (Garage): get the pressure as high as you can in 30 s without the lid blowing off (stars for closer to the limit).
7. **Squeeze to warm** (Push and pull, sealed): push the wall to warm the gas by 50 K; then explain why the Garage wall doesn't.
8. **Cool by pulling** (Push and pull): cool the gas below 250 K without the cooler.
9. **Who is faster?** (Speeds): at 300 K, which kind is faster on average, and by about how many times? (√7 ≈ 2.6)
10. **Same energy** (Speeds): show that big and small particles have the same average energy at one temperature (read both).
11. **Collisions on or off** (Speeds): start with every particle at one speed; turn collisions on and describe what the bar chart does.
12. **Mixing race** (Mixing): make two gases half-mixed in under 100 ps by changing only one thing; then name which change slowed it (bigger radius, heavier mass, colder).
13. **Even it out** (Mixing): when do the arrows match? Stop the stopwatch when the flow is the same both ways.
14. **Mystery gas** (Speeds): a gas of unknown mass; find its mass from its average speed at a set temperature.
15. **Tyre on a hot road** (Workshop): a tyre at 220 kPa at 10 °C; predict the pressure at 50 °C, then test it.

---

## 8. Model outline: `labkit/models/gas.js` (pure, tested in `tests/unit/labkit-models.test.js`)

**State.** A 2D box, width W (variable, 5-15 nm), fixed height H (8.75 nm-ish) and a stated depth D (4 nm) so V = W·H·D.
Particles: arrays of x, y, vx, vy, kind (0 heavy, 1 light, or custom), with per-kind mass (u) and radius (pm). Up to
about 1000 particles. Units: pm, ps, u, K, kPa. A divider (Mixing), a lid gap (escape) and a wall velocity u.

**Each step (fixed dt, sub-stepped):**
- Move: x += v·dt.
- **Particle-particle collisions**: hard discs, elastic, mass-weighted (exchange momentum along the line of centres),
  using a uniform grid (spatial hash) so 1000 particles stay fast; switchable off.
- **Wall collisions**: reflect; on a moving wall v' = 2u − v along its normal (work done); count each hit and its impulse
  2m·v⊥ for the gauge and the hit counter; walls at rest do no work. No gravity.
- **Lid**: particles reaching the top through the open gap leave; count them.
- **Heater/cooler**: scale speeds toward more or less energy at a set rate (a smooth rescale, not random kicks);
  **thermostat** mode for Push and pull holds T.
- **Divider**: a wall in the middle until removed.

**Readouts (functions):**
- `temperature(b)`: from the mean kinetic energy, ⟨½mv²⟩ = kT in 2D (or report with the 3D convention by scaling: state
  which in the notes; the reference's numbers use 3D-like values).
- `pressureIdeal(b)` = N·k·T / V (what the gauge shows by default, as the reference), and `pressureMeasured(b)` from
  wall impulse over a time window (the "realistic gauge" noise option and the hit counter's evidence).
- `hold(b, which)`: given a change, solve the rest: V steady → P from T, N; T steady → rescale speeds to keep T after
  pumps; P via V → new W = NkT/(P·H·D) (move the wall without work, rescale positions); P via T → new T = PV/(Nk),
  rescale speeds. Refuse with a reason (empty box; T would be 0; width out of range).
- `histograms(b, kind)`: speed and kinetic-energy bins (fixed x range, refreshed every 1 ps), per kind and total; plus
  the theoretical 2D Maxwell-Boltzmann curve for overlay (above parity).
- `averages(b)`: mean speed per kind, mean KE per kind.
- `inject(b, kind, n, T)`: add particles at the pump's mouth with speeds drawn from the distribution at T (box's T by default).
- `sides(b)`: for Mixing, the count of each kind on each side, each side's mean T, each kind's centre of mass x, and the
  flow rate across the midline per kind per direction (crossings, averaged over 300 ps).
- `meanFreePath(b)` measured (average distance between collisions) and expected λ = 1 / (2√2 · n · r) in 2D.
- `grahamRatio(m1, m2)` = √(m2/m1).
- `lidBlows(b)`: gauge past its maximum and the lid not already open past a crack.
- `work(b)`: energy given by the moving wall since reset; `heat(b)` from the heater; their sum equals the change in KE (tested).

**Tests:** PV = NkT within 3% for a dilute run (measured vs ideal); halving V doubles P at fixed T; the moving wall warms
the gas (in) and cools it (out) by the predicted energy; light/heavy mean KE equal at equilibrium and speed ratio ≈ √7;
collisions off keeps an initial single speed; Mixing reaches 50/50 and faster for smaller radius, lighter mass, hotter;
energy conserved with heater off and walls still.

---

## 9. Summary of gaps (top 5, for the build)

1. The model (hard discs with masses, moving-wall work, measured vs ideal pressure, hold-constant solver, histograms, side stats) — nothing exists; `particles.js` is Lennard-Jones, single-kind, with gravity and a thermostat, so it cannot be reused as is.
2. Hold-a-quantity-steady with the refusals, plus our graph and table (the core of both gases sims' second screen).
3. Mixing screen with per-side number/mass/radius/temperature, centre-of-mass markers and flow arrows.
4. Speed and energy histograms with per-kind toggles, injection temperature and collisions on/off.
5. Moving-wall work (Explore), with the wall-speed arrow and an energy ledger.
