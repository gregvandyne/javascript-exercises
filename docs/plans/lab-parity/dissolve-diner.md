# Dissolve Diner: depth parity plan (5 Dec 2026)

Activity: **Dissolve Diner** (chemistry; plan rows: "solutes, solvents, concentration, molarity, saturation", grades 7-12).
References (internal checklist only, never shipped): the library's **Concentration** and **Molarity** simulations.
Sources read: `ref/concentration.txt` (teacher guide, Sept 2025), `ref/molarity.txt` (teacher guide, Aug 2023),
`ref/concentration.html`, `ref/molarity.html` (page JSON: description, learning goals, levels, topics).

Confidence marks: **[guide]** stated in the teacher guide; **[page]** stated on the sim page; **[recall]** known from the
simulation itself but not written in either file: confirm by playing the reference once before `depth.json` is frozen.

---

## 1. The references, screen by screen

### 1A. Concentration (one screen)

The guide calls it one screen (the guide's heading says "Explore Screen"; the sim opens straight into it).

**Containers and liquid**
- [ ] A beaker that holds at most 1 L of solution [guide: tick marks in liters by default]
- [ ] Beaker tick marks in liters (default) or milliliters (a preference) [guide]
- [ ] Solution color whose intensity shows the concentration [guide]
- [ ] Undissolved crystals (precipitate) that form on the beaker floor above the saturation point [guide]
- [ ] A "saturated" label on the beaker when crystals are present [recall]
- [ ] Solution volume readout under or in the beaker, in the beaker's units (a preference, off by default) [guide]
- [ ] Solute amount readout in grams under the beaker, counting only dissolved solute (a preference, off by default) [guide]

**Controls (what can be changed)**
- [ ] Water-in faucet ("ADD pure water"), its handle sets the flow rate; stops when the beaker is full [guide; flow-rate handle recall]
- [ ] Drain faucet ("DRAIN solution") at the bottom, flow rate by its handle; drains solution, not crystals [guide; recall]
- [ ] Evaporation slider ("REMOVE water without changing temperature"); springs back to zero when let go [guide; spring-back recall]
- [ ] Solute picker with 8 solutes [guide] (table below)
- [ ] Solid or solution choice: a shaker for the solid, a dropper for a concentrated stock solution [guide]
- [ ] Shaker: dispenses solid only while it is shaken (dragged back and forth) [guide]
- [ ] Dropper: dispenses stock solution while its button is held [guide]
- [ ] "Remove solute" button: removes all the solute, leaves the water [guide]
- [ ] A cap of 7 mol of solute in the beaker; shaker and dropper stop dispensing past it [guide]
- [ ] Reset all [recall]

**Tools**
- [ ] Concentration meter with a draggable probe ("MEASURE molarity") [guide]
- [ ] It reads the solution in the beaker [guide]
- [ ] It reads the stream from the dropper (probe under the dropper while dispensing) [guide]
- [ ] It reads the stream from the drain faucet [recall]
- [ ] It reads the water stream (0) [recall]
- [ ] Meter units: mol/L (default) or percent by mass (a preference) [guide]
- [ ] Meter shows a dash / nothing when the probe is not in liquid [recall]

**Solutes offered and their values** [guide table]

| Solute | Formula | Molar mass (g/mol) | Color | Solubility (mol/L) | Dropper stock (mol/L) |
|---|---|---|---|---|---|
| Drink mix (as sucrose) | C12H22O11 | 342.296 | red | 5.96 at 20 °C | 5.50 |
| Cobalt(II) nitrate | Co(NO3)2 | 182.942 | red | 5.64 at 25 °C | 5.00 |
| Cobalt chloride | CoCl2 | 129.839 | pink | 4.33 at 25 °C | 4.00 |
| Potassium dichromate | K2Cr2O7 | 294.185 | orange | 0.51 at 25 °C | 0.50 |
| Potassium chromate | K2CrO4 | 194.191 | yellow | 3.35 at 25 °C | 3.00 |
| Nickel(II) chloride | NiCl2 | 129.599 | green | 5.21 at 25 °C | 5.00 |
| Copper sulfate | CuSO4 | 159.609 | blue | 1.38 at 25 °C | 1.00 |
| Potassium permanganate | KMnO4 | 158.034 | purple | 0.48 at 25 °C | 0.40 |

Note: every dropper stock is below its solubility, so the dropper alone never makes crystals, but dropping stock and then
evaporating can.

**Model rules stated** [guide]
- [ ] Concentration = solute amount / water volume (dissolved solute's volume ignored)
- [ ] Percent = mass solute / (mass solute + mass water)
- [ ] Constant temperature per solute: 25 °C, drink mix 20 °C (no temperature control)
- [ ] Above the solubility limit, extra solute stays as crystals; readout of grams excludes them

**Options (preferences / page settings)** [guide]
- [ ] Show solute amount (g) · Show solution volume · Beaker units (L / mL) · Meter units (mol/L / %)
- [ ] Sound on, muted, or off · Language · Links off · Pan and zoom off

**Count:** 1 screen; 30 checklist items above, plus 8 solutes in the table (38 counting each solute).

### 1B. Molarity (one screen)

**Containers and liquid**
- [ ] A beaker of solution whose color intensity shows the molarity [page goal "Explain how solution color and concentration are related"; guide]
- [ ] Precipitate particles appear only once the amount passes saturation; more particles the more it is over [guide]
- [ ] A "saturated" label [recall]

**Controls**
- [ ] Solute picker ("CHOOSE solute") [guide]; 9 solutes (below) [recall for the exact list]
- [ ] Solute amount slider, 0 to 1.00 mol ("ADD or remove solute"); qualitative ends (none ... lots) when values are hidden [guide; labels recall]
- [ ] Solution volume slider, 0.200 to 1.000 L ("INCREASE or decrease solution volume") [guide gives the range indirectly; recall]
- [ ] "Show values" checkbox: shows moles, liters and molarity as numbers ("SHOW or hide values") [guide]
- [ ] Reset all [recall]

**Tools / readouts**
- [ ] A vertical molarity meter, 0 to 5 M, with a pointer and the value (qualitative zero ... high when values are hidden) [guide: "full concentration range (0-5 M)"; labels recall]

**Solutes** (the 8 of 1A plus gold(III) chloride, same colors) [recall: confirm list]

| Solute | Formula | Solubility used (mol/L) | Reaches saturation in this screen (max 1 mol in 0.2 L = 5 M)? |
|---|---|---|---|
| Drink mix (sucrose) | C12H22O11 | 5.96 (20 °C) | no |
| Cobalt(II) nitrate | Co(NO3)2 | 5.64 | no |
| Cobalt chloride | CoCl2 | 4.33 | yes |
| Potassium dichromate | K2Cr2O7 | 0.51 | yes |
| Gold(III) chloride | AuCl3 | 2.25 (20 °C) [recall value] | yes |
| Potassium chromate | K2CrO4 | 3.35 | yes |
| Nickel(II) chloride | NiCl2 | 5.21 | no |
| Copper sulfate | CuSO4 | 1.38 | yes |
| Potassium permanganate | KMnO4 | 0.48 | yes |

Guide: "By design, not all solutions will reach saturation", "Drink mix is assumed to have the same solubility as sucrose",
AuCl3 and drink mix at 20 °C, the rest at 25 °C.

**Model rules stated** [guide]
- [ ] Solution volume is the combined volume of solute and water (unlike Concentration)
- [ ] Precipitate appears only past saturation

**Inclusive features** [guide]
- [ ] A tone whose pitch falls as concentration rises (sonification)
- [ ] Past saturation the tone becomes a twinkle that deepens with more precipitate
- [ ] Screen-reader interactive description of the scene and every control
- [ ] Keyboard shortcuts dialog; sound on/off; language; links off

**Count:** 1 screen; 15 checklist items, plus 9 solutes in the table (24 counting each solute).

**Both references together: 2 screens, 45 items (62 counting every solute separately).**

---

## 2. Learning goals and grade levels (from the pages)

**Concentration** (levels on the page: elementary, middle school, high school, university; topics: volume, concentration,
moles, molarity, solubility, solutions, saturation). Goals, summarized:
1. Relate volume and amount of solute to concentration.
2. Relate solution color to concentration.
3. Predict and explain the concentration after any action that adds or removes water, solute or solution.
4. Design a procedure to make a solution of a given concentration.
5. Design and justify a procedure to change a solution from one concentration to another.
6. Identify saturation and predict concentration changes when water or solute changes.

**Molarity** (levels: high school, university; topics: volume, moles, molarity, solubility, solutions, saturation):
1. Relate volume and solute amount to concentration. 2. Relate color and concentration. 3. Calculate molarity (mol/L).
4. Use molarity to calculate dilutions. 5. Compare solubility limits between solutes.

**Our grades:** 7-12 as planned. Built first at 7-8 depth (Decision 3): qualitative concentration, saturation,
percent and g/L, mol/L with given moles. The 9-12 depth (step 8): grams to moles, dilution C1V1 = C2V2, solubility
curves and temperature, ppm, preparing a standard solution.

**Our standards (real ids; each must also be in the seed's tags):**
- `MS-PS1-2` — properties of substances before and after they interact (solubility is one of its listed properties).
- `HS-PS1-3` — bulk properties (solubility) from the strength of electrical forces between particles (9-12 depth).
- `HS-PS1-7` — math with the mole to go between particle and lab scale (9-12 depth).
- `7.RP.A.2` (Common Core) — proportional relationships (concentration as a ratio; double both, same concentration).
- Optional: `HSN-Q.A.1` — choosing and converting units (mol/L, g/L, %, ppm).

Proposed `about` (our words):
- Topics: Solutes and solvents · Concentration · Molarity · Saturation and solubility · Dilution · Color and concentration
- Goals ("I can..."): mix a solution of a given strength and check it with a meter; say how adding water, solute or
  letting water evaporate changes concentration and why; tell when a solution is saturated and what extra solute does;
  work out molarity from moles and liters and the moles needed for a target; plan a dilution from a stock; compare how
  much of different solutes dissolves, and how warming changes it.

---

## 3. Challenge parts in the references

Neither reference has a challenge or game screen. The guides list prompts only:
- Concentration: describe the relationships between solute amount, volume, color and concentration; what happens when
  volume decreases; design a procedure for a given concentration; predict changes for any action and explain.
- Molarity: qualitative relationships first, then quantitative problems; saturation as "more solute than water can
  dissolve".
So every challenge below is above parity.

---

## 4. To be above parity

| # | What we add | Why it beats the references | Size |
|---|---|---|---|
| 1 | **Dilution station screen**: a stock bottle, a pipette with real volumes, a volumetric flask filled to the line; the C1V1 = C2V2 working shown as you go; serial dilution (three flasks) | Molarity's goal "use molarity to calculate dilution" has no tool in either reference | L |
| 2 | **Hot plate and solubility curves screen**: warm or cool the beaker (0-100 °C); solubility changes per solute; crystals dissolve on warming and grow on cooling; a solubility curve graph with the beaker's point on it (saturated / unsaturated / supersaturated regions) | Both references fix the temperature; temperature-dependent solubility is a core 9-12 idea | L |
| 3 | **Both volume rules, named**: a switch for "divide by water volume" vs "divide by solution volume", with the small difference shown | The two references disagree silently (guide notes); we make the difference a teachable moment | S |
| 4 | **More units on the meter**: mol/L, g/L, percent by mass, ppm (and mmol/L at 9-12) | Concentration has two units, Molarity one | S |
| 5 | **Grams and moles side by side**: a balance under the beaker; a "how much to weigh" helper that turns a target molarity into grams via molar mass | Neither reference connects grams to moles on the bench | M |
| 6 | **Kitchen solutes** beside the lab shelf: table sugar, table salt, drink powder, baking soda, with the 8-9 lab solutes kept for parity | A real-world bridge the guides recommend (drink mix) widened for grade 7 | M |
| 7 | **A concentration-vs-time trace**: the meter can record a line graph while you pour, drain or evaporate | Shows "drain keeps concentration, water lowers it" as a picture; neither reference graphs | M |
| 8 | **A particle window (zoom)**: dots for solute particles in a fixed little cube of solution; same count per cube when you drain, fewer when you add water | Neither reference shows particles; this answers "why draining doesn't change concentration" | M |
| 9 | **Supersaturation demo** (9-12): cool a saturated solution slowly; drop a seed crystal; crystals bloom | Beyond both references | S |
| 10 | **Prediction mode**: hide the meter, the student predicts up / down / same before each action, then reveals | The guides' top prompt, built in | S |
| 11 | **Challenges** (section 7): at least 10, with Guided / On my own | References have none | M |
| 12 | **Accessibility**: every faucet, shaker and dropper by keys and buttons; live description of color, volume, crystals; sonification like Molarity's (pitch for concentration, sparkle past saturation) but optional and paired with text; colorblind-safe: concentration shown by a shade bar and number, not color alone | Matches Molarity's best, adds it to the faucet screen Concentration lacks | M |
| 13 | **Teacher use**: Show on my screen with large readouts; a data table students fill as they go (copy to a worksheet); a "freeze the meter" switch for prediction talk; a lesson plan of four chapters | Neither reference has a data table or lesson flow | M |
| 14 | **Lab safety and real hazards card** per lab solute (dichromate, chromate, cobalt and nickel salts are toxic or carcinogenic; permanganate is an oxidizer): a short note, so the activity never suggests trying them at home | Responsible framing; neither reference says it | S |

---

## 5. Proposed `labkit/activities/dissolve-diner/depth.json`

Screen ids are ours: `counter` (the mix-by-hand bench), `recipe` (amount and volume sliders), `dilute` (stock to
flask), `heat` (temperature and solubility).

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "counter",
      "items": [
        "a beaker that holds up to one liter, marked in liters or milliliters",
        "a tap that pours water in, its flow set by the handle",
        "a tap at the bottom that drains the solution, its flow set by the handle",
        "a warm lamp that makes water evaporate while held, and nothing else changes",
        "a shelf of eight lab solutes and four kitchen solutes",
        "a shaker of the solid: shake to add",
        "a dropper of strong stock solution: hold to add",
        "empty out the solute and keep the water",
        "no more than seven moles in the beaker",
        "the solution's color gets deeper as it gets stronger",
        "crystals settle on the bottom when no more will dissolve",
        "a saturated sign",
        "a meter with a probe for the beaker, the dropper's drip, the drain's stream and the water tap",
        "the meter in mol/L, g/L, percent by mass or ppm",
        "the solution's volume, shown or hidden",
        "the dissolved solute in grams and in moles, shown or hidden",
        "a balance under the beaker",
        "a particle window: solute dots in a small cube of the solution",
        "record the meter as a line over time",
        "predict first: hide the meter, choose up, down or same, then show it",
        "start over"
      ]
    },
    {
      "id": "recipe",
      "items": [
        "the same solutes, plus gold chloride",
        "a moles slider from 0 to 1",
        "a liters slider from 0.2 to 1",
        "the molarity bar from 0 to 5 M",
        "show or hide the numbers: moles, liters and molarity",
        "the color gets deeper as the molarity goes up",
        "crystals and a saturated sign past the limit, more crystals the further past",
        "each solute's limit marked on the molarity bar",
        "divide by the water's volume or by the whole solution's volume, and the difference shown",
        "grams from moles with the molar mass",
        "a tone that drops as the solution gets stronger and sparkles past the limit, with sound off by default and words for it",
        "the working: moles divided by liters",
        "start over"
      ]
    },
    {
      "id": "dilute",
      "items": [
        "stock bottles of known molarity for each solute",
        "a pipette that takes a chosen volume",
        "a flask filled with water to its line",
        "the new molarity worked out as you go, stock times volume over the new volume",
        "make a dilution from a dilution, three flasks in a row",
        "compare flasks side by side by color and number",
        "the meter from the counter"
      ]
    },
    {
      "id": "heat",
      "items": [
        "a hot plate and an ice bath, 0 to 100 °C",
        "a thermometer",
        "crystals dissolve as it warms and come back as it cools",
        "the solubility curve for each solute, grams per 100 g of water against temperature",
        "the beaker's point on the curve: under, on or over the line",
        "cool slowly to go past the line, then a seed crystal makes crystals grow",
        "sugar, table salt, potassium nitrate and copper sulfate"
      ]
    }
  ],
  "leftOut": [
    {
      "item": "the reference's exact solubility for every lab solute at every temperature",
      "why": "the heat screen uses four solutes with published curves; the eight lab solutes keep their 25 °C limits on the other screens"
    },
    {
      "item": "pan and zoom by pinch",
      "why": "the Lab kit's stage has its own zoom and 150% text; browser zoom still works"
    },
    {
      "item": "a page setting to turn external links off",
      "why": "the activity has no external links"
    }
  ]
}
```

---

## 6. Model outline: `labkit/models/solutions.js`

Pure, no drawing; tested in `tests/unit/labkit-models.test.js` (the plan's "molarity of a known solution" check).

**Data**
- `SOLUTES`: id → `{ formula, molarMass, color (RGB at full strength), solubility (mol per L of water at its temp),
  tempC, stock (mol/L for the dropper), kind: 'lab' | 'kitchen', ions (particles per formula unit, for the particle
  window and a later link to Salt and Sugar Splash), hazard (short note key) }`. The 8 Concentration solutes with the
  guide's values, AuCl3 (303.33 g/mol, 2.25 mol/L — confirm), plus kitchen: sucrose (342.30), NaCl (58.44, about 6.1
  mol/L of water at 25 °C), sodium bicarbonate (84.01, about 1.2 mol/L at 25 °C), drink powder (as sucrose).
- `CURVES`: g per 100 g water at 0/20/40/60/80/100 °C, interpolated: NaCl 35.7/36.0/36.6/37.3/38.4/39.2;
  sucrose 179/204/238/287/362/487; KNO3 13.3/31.6/63.9/110/169/246; CuSO4 (anhydrous basis) 14.3/20.7/28.5/40/55/75.4.
  (Check each row against the CRC Handbook before shipping.)
- `MAX_MOL = 7`, `BEAKER_L = 1`.

**State** `{ solute, waterL, mol (total), tempC }` — dissolved and solid are derived, never stored, so no drift.

**Functions**
- `limitMol(s)` = solubility(tempC) × waterL; `dissolved(s)` = min(mol, limitMol); `solid(s)` = mol − dissolved.
- `molarity(s, rule)` = dissolved / volume, with `rule: 'water'` (Concentration's) or `'solution'` (water + solute's
  own volume from a per-solute density or partial molar volume; small; Molarity's).
- `gramsPerL`, `percentByMass` = g / (g + waterL × 997 g), `ppm` = mass fraction × 1e6.
- `saturated(s)`: solid > 0 (or within 0.1% of the limit); `overBy(s)` for the precipitate count and sparkle.
- `color(s)`: per-solute absorbance-like mapping, alpha = 1 − 10^(−k × M) with k chosen so the solute's limit is nearly
  opaque; returns an RGBA. Used for the liquid and for "colors match" checks.
- Actions, each returning a new state: `addWater(L)` (clamped to 1 L), `drain(L)` (removes dissolved solute in
  proportion, solid stays), `evaporate(L)` (water only; solute may come out as crystals), `addSolid(mol)`,
  `addStock(L)` (adds water and mol = stock × L), `emptySolute()`, `setTemp(c)`; all respect `MAX_MOL`.
- Recipe screen: `fromSliders(mol, L)`; `molesFor(M, L)`; `gramsFor(M, L)`; `litersFor(mol, M)`.
- Dilute screen: `dilute(M1, V1, V2)` → M2; `serial(M0, [ [V1, V2], ... ])`; `volumeNeeded(M1, M2, V2)`.
- Heat screen: `solubilityAt(solute, tempC)` (g/100 g and mol/L), `region(s)`: 'under' | 'on' | 'over' (supersaturated
  allowed only after a slow cool flag, cleared by a seed crystal or a shake).
- Particle window: `particlesInCube(s, cubeL)` scaled count (e.g. 1 dot = a fixed mmol/L) so the count follows
  concentration, not amount.
- `describe(s)` → words for the live description ("dark blue, about half full, crystals on the bottom").

**Model tests**: 0.5 mol in 0.5 L = 1.00 M; 0.25 L of 2 M diluted to 1 L = 0.50 M; CuSO4 past 1.38 M (in 1 L water)
makes crystals and the dissolved molarity stays 1.38; draining half never changes molarity; evaporating half of
unsaturated 1 M → 2 M; 58.44 g NaCl in 1 L water = 1.00 M (water rule); percent of 342.3 g sucrose in 1 kg water ≈ 25.6%.

---

## 7. Challenge ideas (10+; "Challenge", never "Level")

1. **Make it 1.00 M**: copper sulfate, the counter; any route; Check reads the meter (±0.02).
2. **Same color, half the water**: a cup of drink is given; make a smaller one that tastes (looks) the same.
3. **Up, down or same?** Five quick predictions (add water, drain, evaporate, add solid, add stock) before each reveal.
4. **Find the limit**: shake until the first crystal, read the molarity, and enter the solubility; then compare two
   solutes ("which dissolves more?").
5. **Rescue the crystals**: a beaker has crystals on the floor; get them all to dissolve without the Empty button
   (add water or warm it).
6. **Recipe card**: given 0.30 mol and a target of 1.5 M, set the liters (recipe screen).
7. **Weigh it out**: make 250 mL of 0.40 M sugar water: how many grams? Weigh, add, fill to the line.
8. **Dilute to order**: from 2.0 M stock make 100 mL of 0.25 M with the pipette and flask.
9. **Three in a row**: a serial dilution to 1/1000 of the stock.
10. **Drop by drop**: reach exactly 0.50 M nickel chloride with the dropper only (stock is 5.00 M), then explain
    why water came in too.
11. **Warm it up** (9-12): a cold saturated sugar solution; reach 80 °C and add as much sugar as will now dissolve.
12. **Grow a crystal** (9-12): make a supersaturated solution and trigger it with a seed.
13. **Mystery solute**: a clear unlabeled solute; find its limit and match it to the shelf.

Each has a Guided version (it moves on by itself, never counts a wrong digit) and On my own (judged only on Check).

---

## 8. Uncertain or to confirm by playing the references
- The flow-rate handles, evaporation spring-back, "saturated" label and the meter reading the drain and water streams
  (Concentration) are from memory.
- Molarity's exact solute list (gold(III) chloride and its 2.25 mol/L), slider end labels and the meter's qualitative
  labels are from memory; the guide only confirms 0.2-1.0 mol design range, 0-5 M, sucrose, AuCl3 and drink mix at 20 °C.
