# Reaction Kitchen: depth parity plan (internal)

Activity: **Reaction Kitchen** (`labkit/activities/reaction-kitchen/`), chemistry, planned grades 7-12.
Reference: `balancing-chemical-equations` (teacher guide April 2026, sim 2.1.4).
Internal planning note: the reference's name appears here only as the checklist source (plan section 7). Nothing
below is to be shipped as written; every shipped word is ours.

Sources and how sure each item is:
- **[guide]** stated in the reference's teacher guide (`ref/balancing-chemical-equations.txt`).
- **[page]** stated on the reference's public page (`ref/balancing-chemical-equations.html`, embedded JSON).
- **[walk]** from our knowledge of the running reference, not in the guide. Confirm each on the live walk-through
  before the review (plan 2d: "the review before an activity ships compares the two side by side").

---

## 1. The reference, screen by screen (checklist)

Three screens: an introduction with three equations, a screen of equations by reaction type, and a game.

### Screen 1: Intro (3 equations, small coefficients)

Equations offered:
- [ ] Three unbalanced equations with small coefficients [guide]: make ammonia (N2 + 3H2 -> 2NH3), separate water
      (2H2O -> 2H2 + O2), combust methane (CH4 + 2O2 -> CO2 + 2H2O) [walk: the three]
- [ ] A chooser for the three equations (radio buttons) [guide: "CHOOSE from 3 unbalanced equations"]

Controls:
- [ ] A coefficient spinner under each term, 0 to 3 [guide: "VARY coefficients ... (from 0-3)"]
- [ ] Starting coefficient 0 or 1 (a preference / query option) [guide: initialCoefficient]
- [ ] Hide molecules [guide: "HIDE molecules"]
- [ ] Choose a helper representation: none, balance scales, bar charts [guide: "CHOOSE representation to aid in
      balancing"; "Scales and Bar Charts"]
- [ ] Reset all [walk]

Representations:
- [ ] A reactants box and a products box, each showing one molecule picture per unit of coefficient (space-filling
      molecules, colored by element) [walk]
- [ ] The equation in symbols, with an arrow [walk]
- [ ] Balance scales, one per element: the element's atoms stacked on each pan, the beam tips toward the side with more;
      the scale is highlighted when that element is balanced [guide: "as each atom type is balanced, the scale turns
      yellow"; limitation: level when all coefficients are 0]
- [ ] Bar charts: one bar per element on each side, with counts [guide]

Readouts and feedback:
- [ ] "Balanced" feedback: a smiley, a check mark and the word [guide]
- [ ] The arrow highlights when balanced [walk]
- [ ] Atom counts on the bars [walk]

### Screen 2: Equations (by reaction type)

- [ ] Reaction type: synthesis, decomposition, combustion [guide: "CHOOSE from 3 reaction types"]
- [ ] An equation chooser within each type [guide: "SELECT an equation to start balancing"]
- [ ] Equations offered [walk, to verify; about a dozen per type in the reference], e.g.:
  - synthesis: 2H2 + O2 -> 2H2O; H2 + Cl2 -> 2HCl; CH2O + H2 -> CH3OH; C2H2 + 2H2 -> C2H6; C + O2 -> CO2;
    2C + O2 -> 2CO; C + 2S -> CS2; N2 + 3H2 -> 2NH3; N2 + O2 -> 2NO; 2N2 + O2 -> 2N2O; P4 + 6H2 -> 4PH3;
    P4 + 6F2 -> 4PF3; P4 + 6Cl2 -> 4PCl3; PCl3 + Cl2 -> PCl5; 2SO2 + O2 + 2H2O -> 2H2SO4 (4 terms)
  - decomposition: 2H2O -> 2H2 + O2; 2HCl -> H2 + Cl2; CH3OH -> CO + 2H2; C2H6 -> C2H4 + H2; 2CO2 -> 2CO + O2;
    2NH3 -> N2 + 3H2; 2NO -> N2 + O2; 2NO2 -> 2NO + O2; 4PCl3 -> P4 + 6Cl2; 4PH3 -> P4 + 6H2; ...
  - combustion: CH4 + 2O2 -> CO2 + 2H2O; 2C2H6 + 7O2 -> 4CO2 + 6H2O; C2H4 + 3O2 -> 2CO2 + 2H2O;
    C2H5OH + 3O2 -> 2CO2 + 3H2O; 4NH3 + 3O2 -> 2N2 + 6H2O; 4NH3 + 5O2 -> 4NO + 6H2O; 4NH3 + 7O2 -> 4NO2 + 6H2O;
    CS2 + 3O2 -> CO2 + 2SO2; 2C2H2 + 5O2 -> 4CO2 + 2H2O; ...
- [ ] Coefficient spinners with a wider range than Intro [guide: "VARY coefficients until the equation is balanced and
      in simplest terms"; range to verify]
- [ ] Same helpers: none, scales, bar charts; hide molecules [walk]
- [ ] Feedback for balanced AND for simplest form ("balanced, but not simplest") [guide]
- [ ] Reactants and products boxes with molecules [walk]

### Screen 3: Game

- [ ] Three levels [guide]
  - Level 1: equations with 3 coefficients (combination or decomposition) [guide]
  - Level 2: equations with 4 coefficients [guide]
  - Level 3: 4 coefficients, harder, larger coefficients [guide]
- [ ] 5 randomized equations per level [guide]
- [ ] Coefficients 1-7 [guide]
- [ ] Up to 2 attempts per equation, with feedback [guide]
- [ ] No scales or bar charts while playing [guide]
- [ ] "Show why" after a wrong first attempt: Level 1 shows scales, Level 3 bar charts, Level 2 a mix [guide]
- [ ] Balanced but not lowest coefficients counts as wrong, with a prompt to try again [guide]
- [ ] Timer, switched on before starting a level [guide]
- [ ] Best score per level, and fastest time for that score when the timer was on [guide]
- [ ] Level picker with a star/score display per level; points per equation (more for a first try) [walk]
- [ ] Check, Try again, Show answer, Next buttons [walk]
- [ ] A reward display for a perfect level [walk]
- [ ] Which levels appear can be set by the teacher (query option) [guide: gameLevels]

### Whole sim

- [ ] Accessible names on every control and numeric values for coefficients; partial screen-reader description;
      an accessibility view for teachers [guide]
- [ ] Interactive highlights [guide]; sound on/off [guide]; pan and zoom [guide]
- [ ] Translations [guide: locale]
- [ ] Screen order and first screen set by link [guide]

Reference item count: **3 screens; 38 checklist items** (Intro 14, Equations 7, Game 13, whole sim 4); 44 if each
game level and each reaction-type list is counted separately.

---

## 2. Learning goals and grades

Reference page [page]:
- Description: knowing whether an equation is balanced, what you can change to balance it, and a game to test ideas.
- Learning goals (4): balance a chemical equation; recognize that the number of atoms of each element is conserved in
  a reaction; describe the difference between coefficients and subscripts; translate from symbolic to molecular
  representations of matter.
- Grade levels: Middle School, High School, University (lowGradeLevel 1, highGradeLevel 3).
- Topics (keywords): atoms, chemical formula, molecules, chemical reactions, reactants, products, coefficients,
  subscripts, games, chemical equations, conservation of mass.
- Its alignment list names one Common Core math standard (an ASN URL, not decoded offline).

**Our grades: 7-12** (keep the plan's row). Decision 3: the K-8 wave builds grades 7-8 depth (screens 1-4 and the
first ten challenges); the 9-12 depth (screens 5-6, polyatomic ions and the algebra method) comes in step 8.

**Our standards (real ids):**
- NGSS: `MS-PS1-5` (atoms are conserved, so mass is conserved), `MS-PS1-1` (models of the atoms in simple molecules),
  `MS-PS1-2` (properties before and after a reaction show one happened: used by the "is it a reaction?" items),
  `HS-PS1-7` (mathematical representations that atoms and mass are conserved), `HS-PS1-2` (outcome of a simple
  reaction: the reaction-type and single-replacement items, step 8).
- Common Core math: `6.NS.B.4` (greatest common factor and least common multiple: simplest form, the LCM strategy),
  `6.EE.B.5` (an equation is true for some values: does this set of coefficients make it true), `8.EE.C.8` and
  `HSA-REI.C.6` (systems of linear equations: the algebra method, step 8).

Our sample learning goals (fresh, from the standards):
1. Count the atoms of each element on both sides of a chemical equation, using the formulas and the coefficients.
2. Balance an equation by changing only coefficients, and explain why changing a subscript makes a different substance.
3. Show with a model that the atoms are rearranged, not made or destroyed, so the mass of the reactants equals the mass
   of the products.
4. Move between an equation and a picture of its molecules, in both directions.
5. Write the coefficients in their simplest whole-number ratio.
6. Sort reactions as combining, breaking apart, burning, swapping one partner or swapping two (9-12).

---

## 3. The reference's challenge screen: levels and question types

| Ref level | Equation shape | Coefficients | Question | Help on a miss |
|---|---|---|---|---|
| 1 | 3 terms (combine or break apart) | 1-7, small | type the coefficients | scales |
| 2 | 4 terms | 1-7 | type the coefficients | scales and bars mixed |
| 3 | 4 terms, harder | 1-7, larger | type the coefficients | bar charts |

One question type only (set the coefficients); 5 per level; 2 tries; simplest form required; optional timer;
best score and time kept.

---

## 4. To be above parity

| # | What we add | Why it matters | Size |
|---|---|---|---|
| A1 | **Weigh it** readout: a kitchen scale under each side showing the total mass in u (and g for a mole of each) from real atomic weights, equal when balanced | the reference only counts atoms; "conservation of mass" is its topic but no mass is ever shown | S |
| A2 | **Atom ledger** table: element by element, reactant count, product count, difference, a check per row; copyable | a third helper beside scales and bars, the one students use on paper | S |
| A3 | **Picture it** screen: given a balanced equation, fill the trays with molecules (symbols to pictures); given trays, write the equation (pictures to symbols) | the reference's fourth learning goal is only a "suggestion for use" (hide molecules and draw); we make it a screen with checking | M |
| A4 | **Subscript trap**: a locked subscript the student can try to change; the molecule visibly becomes a different substance with its name (H2O -> H2O2, hydrogen peroxide) | turns the reference's discussion prompt "why coefficients, not subscripts" into something they see | S |
| A5 | **Watch it react**: the reactant molecules break apart into atoms and the atoms re-bond into products, one atom at a time, with a counter showing nothing is gained or lost; reduced-motion shows before/after | the reference never animates the rearrangement | M |
| A6 | Five reaction types, not three: combining, breaking apart, burning, swap one (single replacement), swap two (double replacement and neutralization), plus everyday reactions (baking soda and vinegar, rust, photosynthesis, respiration, propane grill) | wider than the reference's three types; the kitchen setting gives real recipes | M |
| A7 | Polyatomic ions kept together as one unit you can count (SO4, NO3, OH, CO3), with an "count the group" helper (step 8) | the reference has no ionic compounds (space-filling only) | M |
| A8 | **Algebra method** screen (step 8): letters for coefficients, one equation per element, solve the system, scale to whole numbers | links to HSA-REI.C.6; the reference has nothing past trial and error | M |
| A9 | **Strategy coach** (Guided help): suggests the next element to balance (leave single elements like O2 for last, balance the odd one first), names the strategy used; On my own judges only on Check | the reference's guide asks teachers to "compare strategies"; we model them | M |
| A10 | Fractional step for combustion: allow 7/2 O2, then "double everything" button (step 8) | a real strategy the reference's integer spinners forbid | S |
| A11 | State symbols (s), (l), (g), (aq) shown and an "is this a reaction?" set of evidence cards (gas, color change, precipitate, temperature) | MS-PS1-2; the reference has no states | S |
| A12 | Word equations: build the formula equation from names ("methane burns in oxygen to make carbon dioxide and water"), diatomic elements flagged (step 8) | a common exam task the reference skips | M |
| A13 | 14 challenges (reference: 3 levels x 5), each with several question types (Section 6 below) | more kinds of question than "type coefficients" | M |
| A14 | Accessibility: every coefficient a real stepper with keys (up/down, 0-9 typed), each tray described ("3 water molecules: 6 hydrogen, 3 oxygen"), the ledger read aloud, high-contrast element colors with letters on every atom, reduced motion | the reference is "not a fully described experience" [guide] | M |
| A15 | Teacher use: lesson chapters locked to a screen; a challenge-by-challenge progress view in the Hub; a printable worksheet of the same equations; a teacher-picked equation set (a custom list of equations, as the reference's link options do, but chosen in Oomba's lesson builder) | the reference needs URL query strings | M |
| A16 | Larger range: coefficients 0-12 on the free screens; any equation typed in ("Your own recipe") is checked and balanced by the model | the reference's lists are fixed | M |

---

## 5. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "first-dishes",
      "items": [
        "three starter recipes: making ammonia, splitting water, burning methane",
        "pick a recipe",
        "a number dial in front of every substance, 0 to 4",
        "start each dial at 0 or 1",
        "a tray of molecules for the starting side and one for the made side",
        "molecules drawn as balls, colored by element, each atom lettered",
        "hide the molecules and keep the symbols",
        "a helper: none, a balance for each element, bars for each element, or the atom ledger",
        "each element's balance tips to the side with more and lights up when it is level",
        "bars for each element on both sides, with their counts",
        "the atom ledger: each element's count on both sides and the difference",
        "balanced or not, in words, with a sound and a check mark",
        "the arrow lights up when it is balanced",
        "weigh it: the total mass of each side, equal when balanced",
        "try to change a small number in a formula: it becomes a different substance, named",
        "start again"
      ]
    },
    {
      "id": "recipe-book",
      "items": [
        "five kinds of reaction: combining, breaking apart, burning, swap one, swap two",
        "a list of recipes for each kind, more than ten each",
        "everyday recipes: baking soda and vinegar, rust, photosynthesis, breathing, a gas grill",
        "a number dial in front of every substance, 0 to 12",
        "every helper from the first screen",
        "hide the molecules",
        "balanced, and in its simplest numbers, told apart",
        "make it simplest: divide every number by what they share",
        "states shown: solid, liquid, gas, dissolved",
        "weigh it on both sides",
        "type your own equation and the bench checks it"
      ]
    },
    {
      "id": "watch-it",
      "items": [
        "react the balanced recipe",
        "molecules break into atoms and the atoms join into new molecules",
        "an atom counter for each element that never changes",
        "the mass before and after, the same",
        "step through one bond at a time, or play",
        "signs a reaction happened: a gas, a color change, a solid forming, warmth"
      ]
    },
    {
      "id": "picture-it",
      "items": [
        "from symbols to pictures: fill the trays to match a balanced equation",
        "from pictures to symbols: write the equation that the trays show",
        "a shelf of molecules to drag into a tray",
        "count by coefficient and by subscript, side by side",
        "check the match"
      ]
    },
    {
      "id": "ions",
      "items": [
        "groups that stay together: sulfate, nitrate, hydroxide, carbonate, ammonium, phosphate",
        "count a group as one piece",
        "swap one and swap two recipes with groups",
        "parentheses in formulas, counted",
        "word equations to formula equations, with the seven elements that come in pairs flagged"
      ]
    },
    {
      "id": "algebra",
      "items": [
        "letters for the unknown numbers",
        "one equation for each element",
        "set one letter to 1 and solve the rest",
        "fractions allowed, then multiply everything to whole numbers",
        "the answer checked on the bench"
      ]
    }
  ],
  "leftOut": [
    {
      "item": "a countdown timer and fastest-time records on challenges",
      "why": "Oomba's shared challenge flow gives stars and the help modes and never times a student; a teacher who wants pace uses the Hub"
    },
    {
      "item": "a separate scored game screen with three levels of five random equations",
      "why": "replaced by the shared Challenge flow: 14 named challenges across the screens, two tries each in On my own, with generated equations of the same three sizes (3 terms; 4 terms; 4 terms with numbers up to 7) inside them"
    },
    {
      "item": "redox balancing with electrons, and reactions with charges",
      "why": "past the grade 12 general chemistry this activity is for"
    }
  ]
}
```

Step 8 (9-12) screens: `ions`, `algebra`; swap-one, swap-two and the fractional step also arrive then. The K-8 wave
ships `first-dishes`, `recipe-book` (three kinds first), `watch-it`, `picture-it`.

---

## 6. Model outline: `labkit/models/reactions.js` (shared with Leftover Lab)

Pure, no drawing; tested in `tests/unit/labkit-models.test.js`.

- `ELEMENTS`: symbol, name key, atomic weight, color, radius. Reuse `atoms.js` weights for Z <= 20 and
  `molecules.js` colors; add Fe, Cu, Zn, Ag, Br, I, Pb, Mn, Ba.
- `parseFormula('Ca(OH)2')` -> `{ Ca: 1, O: 2, H: 2 }`; parentheses, nested groups, a hydrate dot; also returns the
  grouped view `{ Ca: 1, '(OH)': 2 }` for the ions screen.
- `RECIPES`: each `{ id, kind: 'combine'|'split'|'burn'|'swap1'|'swap2', reactants: [formula...], products: [...],
  answer: [coefficients], states, everyday, grade }`. The answer is checked against `solve()` in the test, so no
  hand-typed coefficient can be wrong.
- `count(eq, coeffs)` -> per element `{ left, right, diff }`.
- `isBalanced(eq, coeffs)` (all diffs 0 and not all zero); `isSimplest(coeffs)` (gcd 1); `simplify(coeffs)`.
- `solve(eq)`: the smallest whole-number coefficients by exact rational Gaussian elimination on the element matrix
  (null space of dimension 1; reports "no unique answer" otherwise). Used for typed-in equations and generated items.
- `massOf(formula)`, `sideMass(eq, coeffs, side)` in u; equal on both sides when balanced (to 1e-9).
- `steps(eq)`: the atom-by-atom script for Watch it (which bonds break, which form, in an order that keeps counts).
- `strategyHint(eq, coeffs)`: the next element to fix (an element in one substance per side first; free elements last).
- `generate({ terms, maxCoeff, kinds, seed })`: a random recipe from the list whose answer fits the bounds, seeded
  (the `rng` in `particles.js`) so a challenge is the same for a whole class.
- `classify(eq)`: the reaction kind from its shape (element + element -> one; one -> several; CxHy(Oz) + O2 -> CO2 + H2O;
  element + compound -> element + compound; compound + compound -> compound + compound).
- `algebraRows(eq)`: one linear equation per element, letters a, b, c..., for the algebra screen.

Known cases for the model test: CH4 + O2 -> CO2 + H2O gives 1,2,1,2; C4H10 combustion gives 2,13,8,10; KClO3 gives
2,2,3; Pb(NO3)2 + KI gives 1,2,1,2; masses equal for every recipe in the list.

---

## 7. Challenge ideas (14; at least 6 required)

All are "Challenge", never "Level". Guided moves on by itself and never counts a wrong digit; On my own judges only on
Check (shared help modes).

1. **First balance** (first-dishes): balance splitting water with the balances helper on.
2. **No helpers** (first-dishes): balance making ammonia with the helpers off and the molecules hidden.
3. **Count the atoms** (first-dishes): given 3 CO2 + 4 H2O, type how many C, H and O atoms (coefficient times subscript).
4. **Subscript or coefficient?** (first-dishes): pick which change keeps the substance (two-choice, four items).
5. **Three dishes** (recipe-book): three generated 3-term recipes, numbers 1-4.
6. **Four dishes** (recipe-book): three generated 4-term recipes, numbers 1-7.
7. **Simplest form** (recipe-book): given a balanced 4,2,4 equation, write it in simplest numbers.
8. **Burn it** (recipe-book): balance propane, then ethanol (burning, odd oxygen).
9. **Weigh the proof** (watch-it): predict the mass of the products from the reactants' mass, then react to check.
10. **Fill the trays** (picture-it): build the molecules for 2 C2H6 + 7 O2 -> 4 CO2 + 6 H2O.
11. **Read the trays** (picture-it): write the balanced equation the trays show.
12. **Baking soda bubbles** (recipe-book, everyday): balance baking soda + vinegar, name the gas.
13. **Keep the group** (ions, step 8): balance Pb(NO3)2 + KI counting nitrate as one piece.
14. **Solve it with letters** (algebra, step 8): write the element equations for a burning recipe and solve them.
15. Extra: **Which kind?** (recipe-book): sort six reactions into the five kinds.
16. Extra: **Find the mistake**: a "balanced" equation where a subscript was changed: find and fix it.

---

## 8. Summary

- Reference: 3 screens, 38 checklist items (44 with sub-items), 1 question type in 3 levels x 5.
- Ours: 6 screens (4 in the K-8 wave, 2 in step 8), 48 depth items, 14 challenges + 2 extras with 8 question types
  (set coefficients, count atoms, choose, simplest form, predict mass, fill trays, write equation, sort kinds).
- Coverage map: ref Intro -> `first-dishes`; ref Equations -> `recipe-book`; ref Game -> the Challenge flow (its three
  equation sizes and the simplest-form rule kept; "show why" = the Guided hint showing the balances or bars). Nothing
  of the reference is left out except the timer and best-time records (stated reason).
- Top 5 above parity: weighing both sides (mass, not just atoms); the Watch it rearrangement; Picture it in both
  directions with checking; five reaction kinds plus everyday and (step 8) ionic recipes, any equation typed in and
  solved by the model; the strategy coach and algebra method.
