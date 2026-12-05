# Depth parity plan: Isotope Island (planned) vs reference "isotopes-and-atomic-mass"

Not built yet. Plan row (docs/plans/science-and-math-lab.md 7a, line 293): "Isotope Island | isotopes, atomic mass,
abundance | 8-12". Wave 2 (Chemistry). Grade 8 depth first, 9-12 depth in step 8 (Decision 3). Neighbours: Atom Forge
(build atoms, grades 6-8) feeds in; Isotope Clock (half-life) and Nucleus Builder (decay) are separate rows, so decay
stays out of this one. Reference sources: `ref/isotopes-and-atomic-mass.txt` (guide, Aug 2023) and
`ref/isotopes-and-atomic-mass.html` (page JSON).

Everything below is TO PLAN (nothing exists). Each item gets the planned home in our activity.

## 1. Reference screens and items

### Screen 1: one isotope ("build isotopes; atomic mass, mass number, abundance")

| # | Reference item | Plan for Isotope Island |
|---|---|---|
| 1 | Readout of the number of protons, neutrons, electrons | Particles panel as in Atom Forge (+/− for neutrons; protons and electrons follow the chosen element). |
| 2 | Add/remove neutrons to make a new isotope | Neutron bucket and drag in/out; keyboard N / Shift+N. |
| 3 | Choose the element (periodic table; the guide notes students asked for heavier ones such as gold) | Periodic table picker, Z 1-20 plus a "heavier" row (Cu, Br, Ag, Au, Pb, U shown as chips) so gold is there. |
| 4 | A balance/scale with the mass, display switchable (mass number or atomic mass) | A dock scale weighing the atom; toggle "mass number" / "mass in u" (atomic mass units, 4-5 decimals). |
| 5 | The atom's symbol | Symbol card (A top left, Z bottom left), shared with Atom Forge's card. |
| 6 | Percent abundance of this isotope in nature (pie) | "Found in nature" pie of the element's stable isotopes with this one lit, and its percent; "trace" for naturally occurring unstable ones (³H, ⁷Be, ¹⁰Be, ¹⁴C, ¹⁸F per the guide). |
| 7 | Stable/unstable: the nucleus shakes, the word appears | Same, from the NIST stable list (atoms.js `stable` extended). |
| 8 | Atomic mass shown only for stable or naturally occurring isotopes, relative to carbon-12 = 12 u | Same rule; a one-line "why" note under the scale. |
| 9 | Electron cloud size differs by element (not a goal) | Cloud scaled by element (relative size only), with the same caveat as Atom Forge. |

### Screen 2: mixtures ("average atomic mass from a mixture; compare with nature")

| # | Reference item | Plan for Isotope Island |
|---|---|---|
| 10 | Make a mixture of isotopes of one element | A sample jar (our art: a tide pool / sample tray) that holds up to 100 atoms. |
| 11 | Add atoms with buckets (drag) or with sliders (choice of input) | Both: drag from one bucket per stable isotope, or a slider/number box per isotope; a switch picks the input. |
| 12 | Percent composition of the mixture (pie) | Live pie and a table (count, percent, mass each). |
| 13 | Average atomic mass of the mixture | Live readout, 3-5 decimals, plus a number line between the isotope masses with the average's marker. |
| 14 | Switch between your mixture and a natural one | "Your sample" / "A sample from nature" switch (our own words); the natural one shows the nearest whole-atom ratio and says when it is approximate (He needs a million atoms). |
| 15 | Choose the element (periodic table) | Same picker as screen 1, limited to elements with two or more stable isotopes plus the single-isotope ones with a note. |
| 16 | Clear the sample | Empty jar button, key 0. |
| 17 | Nature's ratio not always exact (approximation) | Stated on screen when it applies. |

### Reference game screen

None. The reference has no challenge screen; the guide gives sample prompts (middle and high school, listed in
section 3).

### Options (guide's Customization)

| # | Reference item | Plan |
|---|---|---|
| 18 | Choose screens and starting screen | Lesson chapter / lock (shell). |
| 19 | Language | strings.js in the 13 languages. |
| 20 | Turn off external links | n/a (none). |

## 2. Learning goals and grades (reference)

Page `en`: grades Middle School, High School, University. Topics: Isotopes, Atomic Mass. Keywords: periodic table,
isotope(s), atomic mass, atomic weight, mass number, nucleus, stable, unstable, neutron, proton, electron, percent,
abundance, composition. Accessibility features listed on the page: two (vs four for the atom reference).

| Reference goal | Plan (our own "I can" goal) |
|---|---|
| Define isotope using mass number, atomic number, protons, neutrons, electrons | "I can explain what makes two atoms isotopes of the same element." |
| Given information about an element, find the mass and name of an isotope | "I can name an isotope (carbon-13) and find its mass number from its particles." |
| Evidence for/against "all isotopes of an element are equally likely in nature" | "I can use abundance data to show that some isotopes are far more common than others." |
| Average atomic mass from abundance and isotope masses | "I can calculate an element's average atomic mass from its isotopes' masses and abundances." |
| Predict how mass and name change when p, n or e change | "I can predict what changes when an atom gains a neutron, a proton or an electron." |
| Predict how the average changes when abundance changes | "I can predict which way the average atomic mass moves when one isotope becomes more common." |

Our grades: 8-12 (plan). Covers the reference's middle and high school; university depth is out of scope (state it).
Standards (real ids, all match the test's STANDARD pattern): MS-PS1-1 (atomic composition), HS-PS1-1 (periodic table
patterns), HS-PS1-8 (nuclear stability, for the stable/unstable and "trace" items); math link 7.RP.A.3 (percents).
Topics for `about.topics`: Isotopes, Mass number and atomic mass, Natural abundance, Average atomic mass, Stable and
unstable nuclei, Weighted averages.

## 3. Reference sample prompts vs planned challenges

| Reference prompt | Planned challenge (section 6) |
|---|---|
| What is an isotope (key terms) | "Same element?" sort. |
| Why is the mass number whole | "Whole or not?" choice. |
| Boron mixture matching 10.811 u; which is more abundant | "Boron blend". |
| Hydrogen: protium, deuterium, tritium, mass numbers and symbols | "Three hydrogens". |
| "Every isotope equally likely" claim | "Common or rare?". |
| Stability vs abundance | "Find the stable ones", "Why trace?". |
| Formula for average atomic mass | "Chlorine by hand". |
| Neutrons vs stability | "Find the stable ones" (over several elements). |
| Bromine 79.901 u: predict abundances | "Bromine split". |

## 4. Above parity: what we add beyond the reference

1. **(M) A third screen, "Spectrum":** a mass spectrometer view: peaks at each isotope's mass, height = abundance;
   read a spectrum to find the average, or identify a mystery element from its peaks. High-school depth; a
   representation the reference does not have.
2. **(M) Random samples (on the mixture screen):** "Scoop from nature" draws 10, 100 or 1000 atoms at random by the
   natural abundances; the average wobbles for small scoops and settles for big ones (law of large numbers; links to
   Math Lab).
3. **(S) Show the math:** the weighted-average equation filled with the current numbers
   (0.7576 × 34.969 + 0.2424 × 36.966 = 35.45 u), toggleable.
4. **(S) Number line of masses** with the average marker nearer the common isotope.
5. **(S) Heavier elements** (Cu, Br, Ag, Au, Pb, U) so the gold question is answered (Au: one stable isotope, 197).
6. **(M) Isotope chart strip:** for the chosen element, every isotope from the lightest to the heaviest you can make,
   stable ones solid, natural-unstable "trace", others hollow; tap to build it.
7. **(S) Accessibility:** pie as an accessible table; a "describe the sample" button; sonified average (pitch moves
   with the average); every drag has +/− buttons and keys; reduced motion stops the shake.
8. **(S) Scaffold for Atom Forge students:** a "from Atom Forge" link and a one-screen recap of p/n/e.
9. **(M) Challenges with generated numbers** (new elements and abundances each play) on top of the fixed ones.

## 5. Proposed depth.json

```json
{
  "note": "Depth parity (docs/plans/science-and-math-lab.md 2d): each screen and what it has, in our own words. tests/unit/lab-registry.test.js checks the screens; the activity's browser test uses the items.",
  "screens": [
    {
      "id": "isotope",
      "items": [
        "pick an element on the periodic table, including a few heavy ones such as gold",
        "a bucket of neutrons: drag one in or out to make another isotope",
        "the counts of protons, neutrons and electrons",
        "the isotope's name and mass number (carbon-13)",
        "the symbol card with mass number and atomic number",
        "a scale that weighs the atom, showing the mass number or the mass in atomic mass units",
        "stable or unstable, with a shaking nucleus when unstable",
        "how common this isotope is in nature, as a pie with its percent, or trace for rare natural ones",
        "the mass in atomic mass units only for isotopes found in nature",
        "an electron cloud sized for the element",
        "a strip of every isotope of the element, stable ones marked"
      ]
    },
    {
      "id": "mix",
      "items": [
        "pick an element on the periodic table",
        "a sample jar for up to 100 atoms",
        "a bucket for each stable isotope: drag atoms into the jar",
        "or a slider and number box for each isotope",
        "the sample's makeup as a pie and a table",
        "the sample's average atomic mass",
        "a number line of the isotope masses with the average marked",
        "switch between your sample and a sample from nature",
        "scoop a random sample from nature: 10, 100 or 1000 atoms",
        "show the math: the weighted average filled in with the sample's numbers",
        "empty the jar"
      ]
    },
    {
      "id": "spectrum",
      "items": [
        "a mass spectrum of the chosen element: a peak at each isotope's mass, its height the abundance",
        "read a peak's mass and height",
        "the average atomic mass worked out from the peaks",
        "a mystery spectrum to identify"
      ]
    }
  ],
  "leftOut": [
    { "item": "isotopes that decay, and how fast", "why": "half-life and decay are Isotope Clock and Nucleus Builder; here an unstable nucleus only shakes" },
    { "item": "binding energy and mass defect (why an isotope's mass is not a whole number of nucleon masses)", "why": "beyond grade 12 chemistry; the screen says masses are measured relative to carbon-12" },
    { "item": "every element of the periodic table", "why": "elements 1-20 and six heavier ones cover the standards and the common questions; the abundance data for these is checked by a model test" },
    { "item": "the natural sample with its exact ratio for every element", "why": "some ratios need millions of atoms (helium); the sample from nature uses the nearest ratio in 100 atoms and says so" },
    { "item": "university-level depth (isotope ratio analysis, isotopic labelling)", "why": "the activity is for grades 8-12" }
  ]
}
```

Model: `labkit/models/isotopes.js` (new, pure, tested): per element, each isotope's mass in u and natural abundance
(NIST values; e.g. ³⁵Cl 34.96885 u 75.76%, ³⁷Cl 36.96590 u 24.24%; ¹⁰B 10.0129 u 19.9%, ¹¹B 11.0093 u 80.1%; ⁷⁹Br
50.69%, ⁸¹Br 49.31%), "trace" isotopes, the stable list (reuse `labkit/models/atoms.js` ELEMENTS.stable for Z ≤ 20),
`averageMass(sample)`, `natureSample(z, n)`, `randomScoop(z, n, rng)`. Model test: averages equal the standard atomic
weights to the published precision.

## 6. Challenge ideas (12; seed `lab.challenges` needs at least 6)

1. **Three hydrogens** (isotope): build hydrogen-1, -2 and -3 in turn; name each and give its mass number. Check: all
   three made; ³H shows "trace".
2. **Same element?** (isotope): six nucleus cards (p, n); sort into "isotopes of the same element" and "a different
   element". Check: grouped by proton number.
3. **Find the stable ones** (isotope): oxygen (then carbon, then neon): find every stable isotope by adding and removing
   neutrons; tick them off. Check: 16, 17, 18.
4. **Common or rare?** (isotope): predict the most common isotope of carbon, lithium and chlorine, then look. Check:
   predictions vs the pies; feedback uses the claim "all isotopes are equally likely" as the thing to disprove.
5. **Why trace?** (isotope): carbon-14 is unstable but in nature: choose the reason (made new all the time in the air /
   it never decays / it is stable). One choice question, read aloud.
6. **Whole or not?** (isotope): mass number 13 but mass 13.00335 u: choose why one is a count and one a measurement.
7. **Boron blend** (mix): make a boron sample whose average is 10.81 u (within 0.01). Check: about 1 boron-10 for every
   4 boron-11.
8. **Bromine split** (mix): the average is 79.90 u; set the sliders to match and say which isotope is more common.
   Check: about 51% bromine-79.
9. **Chlorine by hand** (mix, Show the math off): given ³⁵Cl 75.76% and ³⁷Cl 24.24% with masses, type the average.
   Check: 35.45 ± 0.01.
10. **Which way?** (mix): a magnesium sample is shown; predict whether the average goes up or down when ten
    magnesium-26 atoms are added, then do it.
11. **Nature in 20** (mix): make a 20-atom neon sample as close to nature as you can. Check: 18 neon-20, 0 neon-21 and 2
    neon-22 (neon-21 is 0.27%, under one atom in 20).
12. **Mystery peaks** (spectrum): two peaks at 63 u (69%) and 65 u (31%): which element? Check: copper (type Cu or
    copper), average 63.55 u.
13. **Big scoop** (mix, random): scoop 10 atoms of chlorine three times, then 1000 once; which average is closest to
    35.45 and why? Choice question.

## 7. Counts

Reference items to plan: 17 screen items + 3 options = 20, all MISSING today (activity not built). Learning goals: 6,
none covered by an existing activity except "find the mass number of an isotope" (Atom Forge carbon13, partial).

Top gaps to close when building: (1) the mixture screen with average atomic mass and the natural-sample comparison;
(2) per-isotope atomic mass (u) and abundance data (new model); (3) the scale with mass number / mass-in-u switch;
(4) abundance pie with "trace"; (5) buckets-or-sliders input.
