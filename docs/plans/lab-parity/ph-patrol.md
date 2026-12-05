# pH Patrol: depth parity plan (5 Dec 2026)

Activity: **pH Patrol** (chemistry; plan row: "acids, bases, the pH scale, strong and weak", grades 6-12).
References (internal checklist only, never shipped): the library's **pH Scale**, **pH Scale: Basics** and
**Acid-Base Solutions** simulations.
Sources read: `ref/ph-scale.txt` (guide, Oct 2025), `ref/ph-scale-basics.txt` (guide, Oct 2025),
`ref/acid-base-solutions.txt` (guide, Sept 2023), and the three pages' JSON (description, goals, levels, topics).

Confidence marks: **[guide]** stated in a teacher guide; **[page]** on the sim page; **[recall]** known from the
simulation, not in the files: confirm by playing it once before `depth.json` is frozen.

---

## 1. The references, screen by screen

### 1A. pH Scale: Basics (one screen)

Same bench as pH Scale's first screen, simplified.

**Containers and liquid**
- [ ] A beaker up to 1.2 L, with tick marks and a volume readout [recall for 1.2 L; guide: "fill the beaker ... 0.50 L"]
- [ ] Each liquid has its own color; battery acid and drain cleaner deliberately the same color [guide]

**Controls**
- [ ] Liquid picker ("CHOOSE an everyday liquid") [guide] — list in 1D
- [ ] Dropper that adds more of the liquid ("ADD more liquid") [guide]
- [ ] Water faucet ("DILUTE with water") [guide]
- [ ] Drain faucet [recall; present on the pH Scale macro screen per its guide]
- [ ] Autofill: switching liquids fills the beaker to 0.50 L (off by default here, a preference) [guide]
- [ ] Reset all [recall]

**Tools / readouts**
- [ ] A pH meter with a probe dragged into the solution ("DRAG the probe ... to measure pH") [guide]
- [ ] The meter's colored 0-14 scale with acidic and basic ends and neutral marked [recall]
- [ ] The pH as a number (two decimals) [guide: "pH 6.00"]

**Options**: autofill; language; interactive highlights; sound; links off; pan and zoom off [guide].

**Count:** 1 screen, 11 items (plus the 12 liquids of 1D).

### 1B. pH Scale (three screens)

**Screen 1 — the beaker (macro)** [guide: "Test the pH of everyday liquids to determine whether each is acidic, basic, or neutral"]
- [ ] Liquid picker with the everyday liquids ("EXPERIMENT with everyday liquids") [guide]
- [ ] Dropper to add liquid [guide]
- [ ] Water faucet to dilute [guide]
- [ ] Drain faucet ("DRAIN beaker contents") [guide]
- [ ] Beaker with volume readout and ticks, up to 1.2 L [recall]
- [ ] pH meter with a probe to dip ("MEASURE the pH") on a colored acidic-to-basic scale with the value [guide; scale recall]
- [ ] The probe also reads the dropper's and the water's stream [recall, uncertain]
- [ ] Liquid colors; battery acid = drain cleaner color [guide]
- [ ] Autofill to 0.50 L on switching (on by default here) [guide]

**Screen 2 — the ions (micro)** [guide: "relate the pH to hydronium ion and hydroxide ion concentrations"]
- [ ] Same liquid picker, dropper, water faucet, drain, beaker [recall]
- [ ] A pH readout (no probe needed) that can be hidden ("HIDE pH ... to make predictions") [guide]
- [ ] A graph of H3O⁺, OH⁻ and H2O drawn as markers on a sliding scale, not bars (the guide explains why: bars made
      students compare heights linearly) [guide]
- [ ] The graph's values in scientific notation, hideable ("HIDE ... concentration") [guide]
- [ ] Switch the graph between concentration (mol/L) and amount (mol) ("SWITCH between concentration and moles") [guide]
- [ ] Switch the graph between logarithmic and linear scales [guide]
- [ ] On the linear scale, zoom buttons to change the scale's power of ten [recall]
- [ ] H3O⁺/OH⁻ ratio view: dots in the beaker in proportion (log between pH 6-8, linear outside) [guide]
- [ ] Particle counts: the number of H3O⁺, OH⁻ and H2O particles in the beaker ("DISPLAY the number of ions and water
      molecules") [guide]

**Screen 3 — your own solution (my solution)** [guide: "Create your own liquid by directly manipulating pH or ion concentration"]
- [ ] A pH spinner with up and down buttons; press and hold to change fast ("ADJUST the pH directly") [guide]
- [ ] Drag the H3O⁺ or OH⁻ marker on the graph; moving one moves the other (Kw) [guide]
- [ ] Concentration or amount; log or linear (as screen 2) [recall]
- [ ] Ratio view: dots showing which ion is the major one ("CHOOSE ratio view") [guide]
- [ ] Particle counts [recall]
- [ ] A liquid that does not change color with pH, on purpose [guide]
- [ ] A fixed volume (no faucets or dropper) [recall]

**pH Scale options**: which screens and their order; opening screen; autofill; language; interactive highlights; sound;
links off; pan and zoom off [guide].

**pH Scale model rules** [guide]
- [ ] An average literature pH for each liquid
- [ ] Dilution: added water adds its own 1 × 10⁻⁷ M of the major ion (no per-liquid Ka); the minor ion from Kw; the
      leveling effect of water (pH tends to 7, never crosses it)
- [ ] Ratio dots: log between pH 6 and 8, linear outside
- [ ] Rounded readouts: a solution may show 7.00 and not be exactly neutral

**Count:** 3 screens, 29 items (plus the 12 liquids of 1D).

### 1C. Acid-Base Solutions (two screens)

**Screen 1 — introduction** [guide]
- [ ] Choose the solution: water, strong acid, weak acid, strong base, weak base ("CHOOSE solution") [guide; list recall]
- [ ] Generic formulas: HA for acids, MOH for a strong base, B for a weak base [guide: "generic representations of
      acids (HA) and bases (B)"; MOH recall]
- [ ] All at 0.010 M initial concentration; weak acid and weak base K = 1 × 10⁻⁷ (hidden) [guide]
- [ ] Views: molecules in a magnifying glass, an equilibrium concentration graph, or neither (just the liquid)
      ("DISPLAY molecules or a graph") [guide; "neither" recall]
- [ ] Show the water molecules (solvent) in the magnifier, a preference, off by default [guide]
- [ ] The graph: one bar per species at equilibrium (e.g. HA, H2O, A⁻, H3O⁺), log scale, labeled as equilibrium
      concentrations [guide]
- [ ] The balanced equation under the beaker, a one-way arrow for strong and a two-way arrow for weak ("COMPARE
      balanced equation") [guide; arrows recall]
- [ ] Tools: a pH meter to dip, pH paper (a strip that changes color when dipped, with a color key), a conductivity
      tester (bulb, battery, two probes) ("USE pH meter, pH paper or conductivity meter") [guide]
- [ ] Meter and paper must be dipped to read [guide]
- [ ] Bulb brightness scales linearly with pH; distilled water does not light [guide]
- [ ] pH paper colors adjusted for colorblind access [guide]
- [ ] Reset [recall]

**Screen 2 — build a solution (my solution)** [guide]
- [ ] Acid or base ("CREATE an acidic or basic solution") [guide]
- [ ] Initial concentration slider, log scale, about 0.001-1 M, with a number ("VARY the initial concentration") [guide; range recall]
- [ ] Strength: weak or strong, and for weak a slider from weaker to stronger, K from 1 × 10⁻¹⁰ to 1 × 10² on a log
      scale, values hidden ("CHANGE the relative strength") [guide]
- [ ] The same three views, three tools and equation as screen 1 ("MEASURE solution conductivity") [guide]

**Acid-Base model rules** [guide]
- [ ] Particles in the magnifier follow the equilibrium concentrations; water's own ionization is ignored
- [ ] K values hidden on the build screen

**Count:** 2 screens, 18 items.

### 1D. Liquids offered (pH Scale and Basics) [recall: confirm the list and values; the guide only names battery acid,
drain cleaner, hand soap, coffee and spit ("spit", "soap", "coffee" also on the page)]

| Liquid | pH used |
|---|---|
| Battery acid | 1.0 |
| Vomit | 2.0 |
| Soda pop | 2.5 |
| Orange juice | 3.5 |
| Coffee | 5.0 |
| Chicken soup | 5.8 |
| Milk | 6.5 |
| Water | 7.0 |
| Spit | 7.4 |
| Blood | 7.4 |
| Hand soap | 10.0 |
| Drain cleaner | 13.0 |

Counting each liquid as an item: pH Scale + Basics add 12 each; Acid-Base Solutions' 5 solutions are already items.

**All three references: 6 screens, 58 items (82 counting every liquid on both pH sims).**

---

## 2. Learning goals and grade levels (from the pages)

- **pH Scale: Basics** (level: middle school; topics: pH, dilution, acids, bases): acidic, basic or neutral; order by
  acidity or basicity; color and pH; predict the effect of volume or dilution.
- **pH Scale** (levels: middle school, high school, university; topics: pH, concentration, dilution, acids, bases):
  the four above, plus: describe at the particle scale how the water equilibrium varies with pH; find the
  concentration of hydroxide, hydronium and water at a given pH; predict qualitatively and quantitatively how dilution
  and volume affect pH and each concentration.
- **Acid-Base Solutions** (levels: high school, university; topics: solutions, acids, bases, equilibrium,
  dissociation): strength as the extent of dissociation; every species present; compare species in weak vs strong;
  concentrated vs dilute; combinations of strength and concentration with the same pH; how a pH meter, pH paper and a
  conductivity tester tell acid from base, strong from weak, concentrated from dilute.

**Our grades:** 6-12 as planned. 6-8 first: acidic / basic / neutral, the 0-14 scale, ordering, dilution trends,
indicators, neutralizing. 9-12 depth (step 8): [H3O⁺] and [OH⁻] from pH and back, Kw, log vs linear, strong vs weak,
Ka and percent dissociation, same pH from different strength and concentration, a titration curve.

**Our standards (real ids):**
- `MS-PS1-2` — properties before and after substances interact (an acid and a base neutralizing; its own examples
  include zinc with hydrogen chloride).
- `HS-PS1-6` — equilibrium: how changing conditions shifts it (weak acid dissociation, dilution).
- `8.EE.A.4` (Common Core) — operations with scientific notation (concentrations like 3.2 × 10⁻⁵ M).
- `HSF-LE.A.4` (Common Core) — logarithms (pH = −log[H3O⁺]) for the 9-12 depth.
- Optional, confirm the clarification text before use: `HS-ESS3-6` (ocean acidification as a human-caused change),
  `HS-LS1-3` (homeostasis: blood held near pH 7.4).
- Note: NGSS has no performance expectation that names acids and bases directly; the ids above are the honest fits.

Proposed `about`:
- Topics: Acids and bases · The pH scale · Hydronium and hydroxide · Dilution · Strong and weak · Indicators and meters
- Goals ("I can..."): sort everyday liquids into acidic, neutral and basic and put them in order; predict how adding
  water changes pH and why it never crosses 7; find the hydronium and hydroxide in a liquid from its pH and say how
  many times more acidic one liquid is than another; tell a strong acid from a weak one with a meter, paper and a bulb;
  make a weak and a strong acid with the same pH; neutralize an acid with a base and find where it turns neutral.

---

## 3. Challenge parts in the references

None as screens. Guide prompts only: predict pH and [H3O⁺] after adding water; two ways to fill the beaker at pH 6.00
(and whether hand soap can do it); estimate [H3O⁺] and [OH⁻] from pH; classify by pH; list properties of acids and bases;
which ions are present; strong vs weak and strength vs concentration; evaluate "strong acids always have a lower pH
than weak acids"; what happens to pH as initial concentration rises. All of section 7 is above parity; several
challenges turn these prompts into checked tasks.

---

## 4. To be above parity

| # | What we add | Why | Size |
|---|---|---|---|
| 1 | **Neutralize screen**: add a base to an acid (or the reverse) drop by drop with a burette; pH meter and a live pH-vs-volume curve; the equivalence point marked; indicator color change at its end point; strong-strong and weak-strong pairs (9-12) | None of the three references mixes an acid with a base; neutralization is central to MS-PS1-2 and high school chemistry | L |
| 2 | **Indicators screen**: red cabbage juice (a kitchen indicator), litmus (red / blue), phenolphthalein, bromothymol blue, universal indicator; dip or add drops; each shows its color range on the scale | The references have pH paper only; indicators are the most common classroom lab | M |
| 3 | **Mix two liquids** on the beaker screen: e.g. lemon juice plus soap; the model gives the combined pH (strong-ion approximation, stated) | References allow one liquid at a time | M |
| 4 | **"How many times more acidic"** readout: compare two beakers side by side; a 10× ladder that shows each pH step is ten times | Directly targets the log misconception the guide describes | S |
| 5 | **More real liquids** (up to ~20): lemon juice, vinegar, tomato juice, black tea, rain, sea water (~8.1), baking soda water, milk of magnesia, ammonia cleaner, bleach, stomach acid; each with a short "where you meet it" note and a safety note for cleaners | Grade 6-8 relevance; the plan's "much better" bar | S |
| 6 | **Particle view of real liquids** (beyond the ratio dots): a magnifier showing H3O⁺ and OH⁻ (and water on demand) for an everyday liquid, the same view the strength screen uses | Bridges the pH screens and the strength screen, which the references keep in separate sims | M |
| 7 | **Percent dissociated** and **Ka shown or hidden**: a gauge for how much of the acid has split; the equation with species sized by amount | Makes "strength = extent of dissociation" visible; the reference hides K and shows no percent | S |
| 8 | **Same pH, different acids** helper: put a weak and a strong acid side by side; sliders for each; a check that says when the pH meters match, and the conductivity and particles that still differ | The reference's best goal turned into a tool | S |
| 9 | **Ocean and body links** (9-12): sea water pH falling from 8.2 to 8.1 explained as about 26% more H3O⁺; blood held at 7.35-7.45 (a buffer named in words, not modeled) | Real-world stakes | S |
| 10 | **Accessibility**: the pH as text, a tone and a position on a textured (not color-only) scale; colorblind-safe pH paper and indicator colors with names ("orange-red, about pH 3"); keyboard for every probe and dropper; live description ("pH 3.50, acidic; there are about 3,000 times more hydronium than hydroxide") | Extends the references' colorblind paper to everything | M |
| 11 | **Teacher use**: Show on my screen; a "hide the number" switch per tool for prediction talk; a class data table (each student tests a liquid, results collect into one sorted pH line); a claim-evidence card for "strong always means lower pH"; a lesson plan of five chapters | References have none | M |
| 12 | **Challenges** (section 7): 12+ | References have none | M |

---

## 5. Proposed `labkit/activities/ph-patrol/depth.json`

Screen ids are ours: `kitchen` (everyday liquids, test and dilute), `ions` (hydronium and hydroxide), `dial` (set the
pH yourself), `strength` (strong and weak, set liquids), `brew` (make your own acid or base), `neutralize` (acid meets
base), `indicators` (color tests). Basics is covered by `kitchen`; the 6-8 build ships `kitchen`, `ions`, `dial`,
`indicators`, `neutralize` (strong only); `strength`, `brew` and the weak titrations are the 9-12 depth (Decision 3),
and the leftOut list says so until they ship.

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "kitchen",
      "items": [
        "a beaker up to 1.2 liters with marks and the volume",
        "twenty everyday liquids, from battery acid to drain cleaner",
        "battery acid and drain cleaner look the same: color doesn't tell you the pH",
        "a dropper to add more of the liquid",
        "a water tap to dilute",
        "a drain tap",
        "fill to half a liter when you pick a liquid, or start empty",
        "a pH probe to dip in, on a 0 to 14 scale from acidic to basic with neutral marked",
        "the pH to two decimals",
        "mix two liquids in the beaker",
        "two beakers side by side, and how many times more acidic one is",
        "where you meet each liquid, and a safety note for cleaners",
        "start over"
      ]
    },
    {
      "id": "ions",
      "items": [
        "the same liquids, dropper, taps and beaker",
        "the pH as a number, shown or hidden",
        "hydronium, hydroxide and water as markers on a scale, not bars",
        "their values in scientific notation, shown or hidden",
        "per liter or in the whole beaker",
        "a log scale or an even scale, with zoom for the even one",
        "dots in the beaker for the hydronium to hydroxide ratio",
        "the number of each particle in the beaker",
        "a magnifier with hydronium and hydroxide, water on demand",
        "a ladder: each pH step is ten times"
      ]
    },
    {
      "id": "dial",
      "items": [
        "set the pH with up and down buttons, hold to go fast",
        "drag hydronium or hydroxide, and the other moves with it",
        "per liter or in the whole beaker, log or even",
        "the ratio dots and the particle counts",
        "a clear liquid that never changes color"
      ]
    },
    {
      "id": "strength",
      "items": [
        "pure water, a strong acid, a weak acid, a strong base and a weak base, all at the same concentration",
        "general formulas for an acid, a strong base and a weak base, and a real example of each",
        "a magnifier with every kind of particle, water shown or hidden",
        "a bar graph of every particle's amount once it has settled, log scale",
        "just the liquid, with neither",
        "the equation: one arrow for strong, two for weak, each part sized by how much there is",
        "how much of the acid or base has split, as a percent",
        "a pH probe to dip",
        "pH paper to dip, with its color key",
        "a bulb tester with two wires; pure water stays dark",
        "start over"
      ]
    },
    {
      "id": "brew",
      "items": [
        "acid or base",
        "how much is dissolved: a slider from 0.001 to 1 mol/L, with the number",
        "strong or weak, and for weak a slider from weaker to stronger",
        "the strength number shown or hidden",
        "the same views, equation, percent split and three tools",
        "two solutions side by side to make the same pH from different acids"
      ]
    },
    {
      "id": "neutralize",
      "items": [
        "an acid in a flask and a base in a burette, or the other way",
        "add drop by drop or in a stream",
        "the pH probe",
        "a live graph of pH against the volume added",
        "the point where acid and base cancel, marked",
        "an indicator that changes color near that point",
        "strong acid with strong base, and weak acid with strong base",
        "the particles: hydronium and hydroxide making water"
      ]
    },
    {
      "id": "indicators",
      "items": [
        "red cabbage juice",
        "red and blue litmus",
        "phenolphthalein",
        "bromothymol blue",
        "universal indicator and pH paper",
        "each indicator's colors drawn on the 0 to 14 scale",
        "test any liquid from the kitchen",
        "each color named in words"
      ]
    }
  ],
  "leftOut": [
    {
      "item": "the exact acid strength of each everyday liquid when diluted or mixed",
      "why": "everyday liquids are mixtures with buffers; like the reference, dilution and mixing use the major ion and water's own ions, stated in the model"
    },
    {
      "item": "water's own ions in the strength and brew magnifier",
      "why": "at these concentrations they are too few to draw; the pH math still includes them"
    }
  ]
}
```

---

## 6. Model outline: `labkit/models/acidbase.js`

Pure, no drawing; tested in `tests/unit/labkit-models.test.js`.

**Constants**: `KW = 1e-14` (25 °C), `NA = 6.022e23`, `H2O_M = 55.4` mol/L (water's own concentration, for the graph).

**Everyday liquids** — `LIQUIDS`: id → `{ pH, color, aloudKey, note, hazard }` (the 12 of 1D plus ours: lemon juice
2.2, vinegar 2.9, tomato juice 4.3, black tea 5.5, rain 5.6, sea water 8.1, baking soda water 8.3, milk of magnesia
10.5, ammonia cleaner 11.5, bleach 12.5, stomach acid 1.5 — literature averages, confirm).

**Beaker state** `{ volumeL, nH (mol H3O⁺), nOH (mol OH⁻) }` — the reference's simplification, stated:
- `fromLiquid(id, V)`: the major ion from the pH (n = 10^−pH × V or 10^(pH−14) × V), the minor from Kw.
- `addWater(state, V)`: adds 1e-7 × V of each ion (water's own), then re-equilibrates.
- `addLiquid`, `mix(a, b)`: sums nH and nOH, then **neutralize**: they cancel to water down to Kw
  (solve x for (nH − x)(nOH − x) = Kw × V²). This gives correct strong-ion mixing and the leveling at pH 7.
- `drain(state, V)`: proportional.
- `pH(state)`, `pOH`, `cH`, `cOH`, `particles(state)` (counts = c × V × NA, shown in scientific notation), `ratio(state)`
  (the dot ratio, log between 6-8 like the reference, or true ratio as an option), `timesMoreAcidic(a, b)` = 10^(pHb−pHa).

**Generic acids and bases (strength and brew screens)**
- `solve({ type: 'acid'|'base', C, K, strong })` → equilibrium concentrations of every species and the pH, by an exact
  charge balance solved with bisection on [H3O⁺] (includes water's ions; stable from K = 1e-10 to 1e2 and C = 1e-3 to 1).
  - acid HA: [A⁻] = C·K/(K + h), [HA] = C − [A⁻], h = [A⁻] + Kw/h.
  - base B: [BH⁺] = C·Kb/(Kb + oh), oh = [BH⁺] + Kw/oh. Strong base MOH: [M⁺] = C, [OH⁻] = C + Kw/oh.
- `percentSplit`, `conductivity(species)` (Σ c·λ with generic λ; bulb brightness from it, dark for pure water),
  `paperColor(pH)` (a colorblind-safe universal scale table, 0-14), `equationParts(type, strong)`.
- Reference cases (tests): strong acid 0.010 M → pH 2.00; weak acid 0.010 M, K 1e-7 → pH 4.50; strong base 0.010 M →
  pH 12.00; weak base 0.010 M, K 1e-7 → pH 9.50; water → 7.00.

**Neutralize screen**
- `titrate({ acid: {C, V, K|strong}, base: {C, K|strong}, added })` → pH, by the same charge balance with both
  partners present (covers before, at and after equivalence, and the weak-acid buffer region); `equivalence(V)`
  (C_a V_a / C_b); `curve(steps)` for the graph. Test: 25 mL 0.10 M strong acid with 0.10 M strong base → pH 7.00 at
  25 mL, ~12.2 at 35 mL; acetic acid (Ka 1.8e-5) half-equivalence pH = 4.74, equivalence ≈ 8.7.

**Indicators** — `INDICATORS`: id → list of `[pHfrom, pHto, color, colorNameKey]`: litmus (red below ~4.5, blue above
~8.3), phenolphthalein (colorless below 8.2, pink 8.2-10, magenta above), bromothymol blue (yellow below 6.0, green,
blue above 7.6), red cabbage (red ~2, pink, purple ~7, blue ~8, green ~10, yellow ~12), universal (rainbow 1-14).
`indicatorColor(id, pH)` interpolates inside a range. (Confirm ranges against a standard table.)

**Words** — `describe(state)` for the live description (pH, acidic / neutral / basic, how many times more hydronium than
hydroxide).

---

## 7. Challenge ideas (12+)

1. **Sort the shelf**: drag eight liquids onto the 0-14 line in order (test them first).
2. **Acid, base or neither?** Classify six liquids with the probe, then with litmus only.
3. **Two roads to pH 6**: fill the beaker to a pH of 6.00 ± 0.05 two different ways; then explain why hand soap can't.
4. **Never past 7**: dilute coffee as far as you can; predict and check whether it ever turns basic.
5. **Ten times**: make a solution exactly ten times less acidic than the starting one (one pH step), and say how much
   water it took.
6. **Read the ions**: given pH 3.00, enter [H3O⁺] and [OH⁻] (ions screen, values hidden, then revealed).
7. **Dial it**: on the dial screen, set [OH⁻] = 1 × 10⁻⁵ M and enter the pH.
8. **Cabbage detective**: identify three unknown liquids from cabbage-juice colors alone.
9. **Neutral zone**: neutralize 100 mL of a strong acid with a base to pH 7 ± 0.2; then find the volume that did it.
10. **Same pH, different acid** (9-12): make a weak acid and a strong acid with the same pH; then show two ways they
    still differ (conductivity, particles).
11. **Strong vs concentrated** (9-12): agree or disagree with "a strong acid always has a lower pH than a weak acid",
    with two solutions as evidence.
12. **Find the end point** (9-12): titrate an unknown acid and work out its concentration from the volume of base.
13. **Ocean check** (9-12): sea water falls from pH 8.2 to 8.1; enter how many times more hydronium that is.

---

## 8. Uncertain or to confirm by playing the references
- The everyday liquid list and pH values (only coffee, spit, soap, battery acid, drain cleaner are named in the files).
- 1.2 L beaker, whether the probe reads the streams, linear-scale zoom buttons, the My Solution beaker being fixed in
  volume, the "neither" view and MOH in Acid-Base Solutions, the concentration slider's range.
