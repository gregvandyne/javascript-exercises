# Leftover Lab: depth parity plan (internal)

Activity: **Leftover Lab** (`labkit/activities/leftover-lab/`), chemistry, planned grades 8-12.
Reference: `reactants-products-and-leftovers` (teacher guide November 2024, sim 1.3.7).
Internal planning note: the reference's name appears here only as the checklist source (plan section 7).

Sources: **[guide]** teacher guide (`ref/reactants-products-and-leftovers.txt`); **[page]** public page JSON;
**[walk]** our knowledge of the running reference, to confirm on the live walk-through before review.

Own idea of play (not the reference's): the reference's everyday analogy is a sandwich shop. Ours is **the Bike
Shop** in Oomba's workshop: frames, wheels, seats and handlebars make bikes, trikes and wagons, and the same bench then
runs real reactions. Food is avoided on purpose so the analogy is not theirs.

---

## 1. The reference, screen by screen (checklist)

Three screens: an everyday-analogy screen, a molecules screen, and a game.

### Screen 1: Sandwiches (everyday analogy)

- [ ] Recipe choice: a cheese sandwich, a meat-and-cheese sandwich, and a custom recipe [guide: "CHOOSE your sandwich
      recipe", "CREATE custom sandwich recipes"; the two named recipes are walk]
- [ ] Ingredients: bread, meat, cheese [walk]
- [ ] Custom recipe: set how many of each ingredient one sandwich uses (the coefficients) [guide]
- [ ] A custom recipe must use at least 2 items [guide]
- [ ] Up to 3 ingredients (the analogy's extension past the chemistry's 2 reactants) [guide: model simplifications]
- [ ] A spinner for the number of each ingredient you start with [guide: "CHANGE the number of reactants"]
- [ ] A Before box: the ingredients, stacked by kind for easy comparison [guide: "Items are stacked"]
- [ ] An After box: sandwiches made and leftovers [guide: "SEE the number of product sandwiches and leftovers"]
- [ ] Counts under each item in the After box [walk]
- [ ] The recipe shown as an equation with an arrow (2 bread + 1 cheese -> 1 sandwich) [walk]
- [ ] Reset all [walk]

### Screen 2: Molecules

- [ ] Choose between three reactions [guide]: make water (2H2 + O2 -> 2H2O), make ammonia (N2 + 3H2 -> 2NH3),
      combust methane (CH4 + 2O2 -> CO2 + 2H2O) [walk: the three]
- [ ] A spinner for the number of each reactant's molecules [guide: "CHANGE the number of reactant molecules"]
- [ ] Before box with reactant molecules; After box with product molecules and leftovers [guide/walk]
- [ ] Counts of products and leftovers [guide]
- [ ] Hide molecules [guide]
- [ ] Molecules, not moles: the limiting reactant can have leftover molecules (5 H2 + 3 O2 makes 4 H2O and leaves 1 H2, the limiting one, and 1 O2) [guide]
- [ ] Space-filling molecules, colored by element; no ionic compounds [guide: model simplifications]
- [ ] The balanced equation shown above the boxes [walk]
- [ ] Reset all [walk]

### Screen 3: Game

- [ ] Three levels [guide]
  - Level 1: find the number of reactant molecules (Before), given the After [guide]
  - Level 2: find products and leftovers, one-product reactions [guide]
  - Level 3: find products and leftovers, two-product reactions [guide]
- [ ] 5 random questions per level [guide]
- [ ] One question per level where the reactant amounts make no product [guide]
- [ ] 2 attempts; after 2 wrong, the answer is shown [guide]
- [ ] Stars track the highest previous score [guide]
- [ ] A timer to enable before a level [guide]
- [ ] Hide molecules or hide numbers, for more challenge [guide]
- [ ] Reactions drawn from a larger pool than the Molecules screen [walk], e.g. one product: 2H2 + O2 -> 2H2O,
      H2 + Cl2 -> 2HCl, H2 + F2 -> 2HF, C + O2 -> CO2, 2C + O2 -> 2CO, 2CO + O2 -> 2CO2, C + CO2 -> 2CO,
      C + 2S -> CS2, N2 + 3H2 -> 2NH3, N2 + O2 -> 2NO, 2NO + O2 -> 2NO2, 2N2 + O2 -> 2N2O, P4 + 6H2 -> 4PH3,
      P4 + 6F2 -> 4PF3, P4 + 6Cl2 -> 4PCl3, PCl3 + Cl2 -> PCl5, 2SO2 + O2 -> 2SO3; two products: CH4 + 2O2 ->
      CO2 + 2H2O, 2C2H6 + 7O2 -> 4CO2 + 6H2O, C2H4 + 3O2 -> 2CO2 + 2H2O, C2H5OH + 3O2 -> 2CO2 + 3H2O,
      4NH3 + 3O2 -> 2N2 + 6H2O, 4NH3 + 5O2 -> 4NO + 6H2O, 4NH3 + 7O2 -> 4NO2 + 6H2O, CS2 + 3O2 -> CO2 + 2SO2,
      CH4 + H2O -> 3H2 + CO, 2C + 2H2O -> CH4 + CO2, ...
- [ ] Spinners in the boxes for the answer; Check, Try again, Show answer, Next [walk]
- [ ] Quantities kept small (0 to about 8 molecules per reactant) [walk]
- [ ] A level picker with star scores; a reward display for a perfect level [walk]
- [ ] Which levels appear can be set by link [guide: gameLevels]

### Whole sim

- [ ] Sound on/off; translations; pan and zoom; links on or off; screen order by link [guide]

Reference item count: **3 screens; 33 checklist items** (analogy 11, molecules 9, game 12, whole sim 1); 36 with
the three game levels counted separately.

---

## 2. Learning goals and grades

Reference page [page]:
- Description: make your own sandwich, see how many you can make from different amounts; the same with reactions; a
  game with a perfect score to aim for.
- Learning goals (6): atoms are conserved; use an everyday experience to describe what a limiting reactant means;
  identify the limiting reactant; predict products and leftovers from reactant amounts and the balanced equation;
  predict initial reactant amounts from the products and leftovers; translate from symbolic to molecular pictures.
- Grade levels: Middle School, High School, University (lowGradeLevel 1, highGradeLevel 3).
- Topics (keywords): atoms, reaction, chemical formula, molecules, chemical reactions, limiting reactants, reactants,
  products, leftovers, sandwich, coefficients, subscripts, games, excess reactant, conservation of mass.
- Alignment list: seven Common Core math standards (ASN URLs, not decoded offline).

**Our grades: 8-12.** Decision 3: grade 8 depth (screens 1-3, molecules only, whole numbers) in the K-8 wave; moles,
grams and yield (screens 4-5) in step 8.

**Our standards (real ids):**
- NGSS: `MS-PS1-5` (atoms conserved in a reaction), `HS-PS1-7` (mathematical representations: atoms and mass
  conserved; stoichiometry), `MS-PS1-1` (models of simple molecules).
- Common Core math: `6.RP.A.1` (ratio language), `6.RP.A.3` (ratio reasoning: tables, scaling), `7.RP.A.2`
  (proportional relationships: products against one reactant until it runs out), `HSN-Q.A.1` (units to guide
  multi-step problems: grams to moles to grams, step 8).

Our sample learning goals:
1. Use a recipe to find how many products you can make and what is left over, and say which part ran out first.
2. Find the limiting reactant from the balanced equation and the number of each reactant's molecules.
3. Predict the products and leftovers of a reaction, and work backward from them to the starting amounts.
4. Show that every atom you start with is in a product or a leftover after the reaction.
5. Explain why the reactant that runs out first is not always the one there is least of.
6. (9-12) Find the limiting reactant and the theoretical yield from masses in grams, and the percent yield.

---

## 3. The reference's challenge screen: levels and question types

| Ref level | Asked | Given | Reactions | Special |
|---|---|---|---|---|
| 1 | the Before (reactant counts) | the After | any | one no-product question |
| 2 | products and leftovers | the Before | one product | one no-product question |
| 3 | products and leftovers | the Before | two products | one no-product question |

5 questions per level; 2 tries then the answer; optional timer; hide molecules or numbers; stars for best score.

---

## 4. To be above parity

| # | What we add | Why | Size |
|---|---|---|---|
| A1 | **Bike Shop** analogy with four parts (frame, wheel, seat, handlebar) and three ready builds (bike, trike, wagon) plus a custom build of 2-4 parts with 0-4 of each | original play; one more part than the reference's three | M |
| A2 | **Watch it react**: molecules collide, break and rebuild one reaction at a time, with the leftover molecules sliding aside; the atom count per element stays on screen | the reference jumps Before to After | M |
| A3 | **Atom audit** bars: per element, atoms Before vs After (products + leftovers), always equal | goal 1 shown, not just stated | S |
| A4 | **Run-out graph**: product made against the number of one reactant, the other held fixed; the line rises then goes flat where the held one runs out, with the switch point marked | the ratio idea as a graph (7.RP.A.2); not in the reference | M |
| A5 | **Ratio check**: the "have / need" ratio for each reactant as a bar, the shortest bar is the limiting one, labeled | the standard strategy, made visual | S |
| A6 | **Predict first** switch: enter your predicted products and leftovers before the After box shows | prediction is the reference's game only; we put it in Explore too | S |
| A7 | More reactions on the bench: 12 one-product, 12 two-product, 3 three-reactant (2SO2 + O2 + 2H2O -> 2H2SO4, ...) and 4 everyday (baking soda and vinegar, rusting, burning propane, photosynthesis) | the reference's Molecules screen has three | S |
| A8 | **Scale up** screen (step 8): the same reaction in moles, then grams, with a molar-mass card per substance; fractional reaction amounts allowed, so no limiting-reactant leftovers (the reference's discussion prompt, built) | the reference avoids mass and moles on purpose | L |
| A9 | **Yield** (step 8): theoretical yield, an "actual yield" you weigh, percent yield; excess remaining in grams | standard high-school stoichiometry | M |
| A10 | **Hide anything**: hide molecules, hide numbers, hide the equation; any one in Explore as in challenges | more combinations than the reference | S |
| A11 | 14 challenges with six question types (Section 7) | reference: one type per level | M |
| A12 | Accessibility: steppers with keys; each box described in words ("Before: 5 hydrogen, 3 oxygen; After: 4 water, 1 hydrogen left"); the run-out graph has a table; reduced motion skips the animation | the reference is not described | M |
| A13 | Teacher use: lesson chapters; a "class tally" prompt (each student picks starting amounts, the Hub collects which reactant ran out); the same reactions on a worksheet | the reference's suggestion to "compare strategies" built in | M |

---

## 5. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "bike-shop",
      "items": [
        "ready builds: a bike, a trike and a wagon",
        "your own build: two to four kinds of part, up to four of each",
        "parts: frames, wheels, seats and handlebars",
        "set how many of each part you start with",
        "the parts on the bench, lined up by kind",
        "what you built and what is left over",
        "the count of each",
        "the build written as a recipe with an arrow",
        "which part ran out first, named",
        "have and need bars: the shortest one runs out",
        "guess first, then build",
        "start again"
      ]
    },
    {
      "id": "reactions",
      "items": [
        "making water, making ammonia, burning methane, and more than twenty other reactions",
        "reactions with three reactants",
        "everyday reactions: baking soda and vinegar, rust, a gas grill, photosynthesis",
        "set how many molecules of each reactant",
        "the molecules before, the molecules after",
        "products and leftovers counted",
        "a leftover can be the reactant that ran out first, because molecules come whole",
        "the balanced equation above",
        "hide the molecules, hide the numbers or hide the equation",
        "have and need bars for each reactant",
        "guess first, then react",
        "the atoms of each element before and after, always equal",
        "start again"
      ]
    },
    {
      "id": "watch-it",
      "items": [
        "react one at a time, or all at once",
        "molecules break into atoms and join into products",
        "leftovers slide aside",
        "an atom counter for each element",
        "pause and step"
      ]
    },
    {
      "id": "run-out",
      "items": [
        "hold one reactant, change the other",
        "products made, graphed against the reactant you change",
        "the point where the held reactant runs out, marked",
        "leftovers graphed too",
        "the numbers in a table you can copy"
      ]
    },
    {
      "id": "scale-up",
      "items": [
        "amounts in molecules, in moles or in grams",
        "a molar mass card for each substance",
        "the limiting reactant from grams",
        "the most product you can make, in grams",
        "the excess left, in grams",
        "an actual amount you weigh and the percent yield"
      ]
    }
  ],
  "leftOut": [
    {
      "item": "a countdown timer and best-time records",
      "why": "Oomba's shared challenge flow gives stars and the help modes and never times a student"
    },
    {
      "item": "a separate scored game of three levels with five random questions each",
      "why": "replaced by the shared Challenge flow: its three question kinds (find the starting amounts; find products and leftovers with one product; with two products) and the no-product case are all in the 14 challenges, with generated numbers"
    },
    {
      "item": "the reference's food analogy",
      "why": "an original analogy (the bike shop) does the same job: a recipe, parts that run out, leftovers"
    }
  ]
}
```

---

## 6. Model outline: `labkit/models/reactions.js` (shared with Reaction Kitchen)

Adds to the Reaction Kitchen functions:
- `react(eq, have)`: `have` = reactant counts. Extent `x = min_i floor(have_i / coeff_i)` (molecules); returns
  `{ extent, products: coeff_j * x, leftovers: have_i - coeff_i * x, limiting: [ids with smallest have/coeff] }`.
  Ties: every tied reactant is limiting, none left.
- `reactMoles(eq, moles)`: same with real-valued extent (no floor); `reactGrams(eq, grams)` through `massOf`.
- `ratios(eq, have)`: `have_i / coeff_i` per reactant for the have/need bars.
- `runOut(eq, holdId, holdN, varyId, max)`: the series of products and leftovers for the graph and the switch point
  `holdN * coeff_vary / coeff_hold`.
- `startsFrom(eq, after)`: Level-1-type inverse: the starting counts that give an After (unique when the limiting
  reactant has no leftover; the generator only asks uniquely answerable ones).
- `audit(eq, before, after)`: atoms per element on both sides (equal or the test fails).
- `percentYield(actual, theoretical)`.
- `generate({ kind: 'before'|'after1'|'after2'|'grams', max, seed, noProduct })` seeded per class.
- `BUILDS` for the shop: parts and recipes (bike 1 frame + 2 wheels + 1 seat + 1 handlebar; trike 1 + 3 + 1 + 1;
  wagon 1 frame + 4 wheels + 1 handlebar) using the same `react`.

Known cases: 5 H2 + 3 O2 -> 4 H2O, 1 H2 and 1 O2 left, H2 limiting; 2 CH4 + 3 O2 -> 1 CO2 + 2 H2O, with 1 CH4 and 1 O2 left (O2 limiting, yet one O2 molecule is left over);
10.0 g H2 + 64.0 g O2 -> about 72.1 g H2O with about 1.9 g H2 left (4.96 mol H2, 2.00 mol O2, O2 limiting;
the test computes these from the weights 1.008 and 15.999, never typed).

---

## 7. Challenge ideas (14 + extras)

1. **Bike count** (bike-shop): 7 wheels, 3 frames, 4 seats, 3 handlebars: how many bikes, and what is left?
2. **Run out first** (bike-shop): pick starting parts so that seats run out first for a trike build.
3. **Design a build** (bike-shop): make your own build where 8 wheels and 4 frames leave nothing over.
4. **Water count** (reactions): 6 H2 and 4 O2: products and leftovers.
5. **Not the smallest pile** (reactions): a case where the reactant with more molecules is limiting (N2 + 3H2), explain
   with the have/need bars.
6. **Nothing made** (reactions): find starting amounts that make no product (the reference's special case).
7. **Work backward** (reactions): given the After (3 CO2, 6 H2O, 2 O2 left), find the Before.
8. **Two products** (reactions): generated two-product reactions, numbers up to 8.
9. **Hidden molecules** (reactions): products and leftovers with the molecules hidden.
10. **Count the atoms** (watch-it): predict how many oxygen atoms are on the bench after the reaction.
11. **Where it turns** (run-out): find on the graph how much H2 uses up 5 O2 exactly.
12. **Grams to grams** (scale-up, step 8): 16 g CH4 and 48 g O2: limiting reactant and grams of water.
13. **Percent yield** (scale-up, step 8): weigh the product, compute the yield.
14. **Excess left** (scale-up, step 8): grams of the excess reactant remaining.
15. Extra: **Three reactants**: products and leftovers for 2SO2 + O2 + 2H2O -> 2H2SO4.
16. Extra: **Molecules or moles?**: same numbers, molecules then moles: why does a leftover vanish?

---

## 8. Summary

- Reference: 3 screens, 33 checklist items (36 with sub-items); 3 question kinds (find the Before; products and
  leftovers with one product; with two products), 5 per level, one no-product case each.
- Ours: 5 screens (3 in the K-8 wave, `scale-up` and the yield items in step 8), 41 depth items, 14 challenges + 2
  extras with 7 question kinds (count builds, design a recipe, products and leftovers, work backward, no-product,
  read the run-out graph, grams and yield).
- Coverage map: ref analogy screen -> `bike-shop` (own analogy); ref Molecules -> `reactions` (3 reactions become
  25+); ref Game -> the Challenge flow (all three question kinds and the no-product case kept; hide molecules / hide
  numbers kept and also in Explore).
- Top 5 above parity: the run-out graph and have/need bars (the limiting idea as ratio and graph); Watch it react with
  an atom audit; predict-first in Explore; the scale-up screen in moles and grams with percent yield (step 8); an
  original four-part analogy with custom builds of 2-4 parts.
