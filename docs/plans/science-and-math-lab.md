# Science and Math Lab: a plan (5 Dec 2026)

The owner sent a screenshot of a free simulation library's "Build a Molecule" page and asked: "Create a plan for building
all of these into a science section in oomba. These would all live under Classroom tools under two cards called Science
and Math Mini-Games. Each lesson should include Topics and Sample learning goals and they should be distinctly different
from these tools and in the oomba branding with no attribution to phet. The graphics should be much better. They should
appear in the hub like the rest of the activities and the chat should be updated with knowledge of all of these games."

## 0. The goal, and the one rule that shapes everything

About 77 short interactive activities, every one of them new: 56 for science (chemistry, physics, earth and space,
life science) and 21 for math. Each one teaches the same topics as a well-known free simulation library, which is what
the owner wants covered, but each is Oomba's own:

- **Original work, nothing copied.** No code, art, layout, screen design, names, wording or learning-goal text from that
  library. Its simulations are CC BY, so anything copied would need the attribution the owner doesn't want. Building our
  own needs none. A topic (atoms, density, slope) belongs to nobody. A particular screen, sim name or sentence does.
  - Every activity gets its own name, its own idea of play (a story, a goal, a place in Oomba's world) and its own art.
  - Its Topics and Sample learning goals are written fresh from the standards (NGSS, Common Core), not reworded from
    that library's pages.
  - A test fails the build if "PhET", "University of Colorado" or a source sim's name appears in anything shipped
    (`tests/safety/no-third-party-names.test.js`, a new test). This plan names the source sims only as a coverage
    checklist (section 7). It is internal and never shown to anyone.
- **Distinctly different, and better.** A sim library gives a sandbox. Oomba gives each topic three ways in:
  1. **Explore**: the sandbox, with better art.
  2. **Challenge**: levels with a goal, stars and the help modes every Oomba activity shares (Guided / On my own; Guided
     moves on by itself and never counts a wrong digit; On my own judges only on Check).
  3. **Lesson**: short chapters a teacher assigns, with progress the class view and the Hub can read.

  Each is read aloud, works on phones, and is translated into Oomba's 13 languages.
- **Depth parity: at least as deep as the library's simulation on the same topic** (Decision 6). An activity covers
  everything that simulation lets a student do:
  - every one of its screens, as an Oomba screen of our own design;
  - every control (what can be changed), tool (ruler, stopwatch, protractor, probes), representation (arrows, graphs,
    bar charts, equations, 3D views) and readout.

  Explore covers all of it; Challenge and Lesson come on top. Section 2d says how this is checked.

## 1. Where they live

### 1a. Classroom tools: two cards

"Classroom tools" is the Learn page's section that holds the quiet noise meters today (`server/routes/discover.js`
TOPICS `tools`; `server/learn.js` CLASS_TOOLS). Two new collection cards go there:

| Card | Opens | Holds |
|---|---|---|
| 🔬 **Science** | `/learn/science` (a new subject hub page, like `/learn/math-games`) | every science activity, in four shelves: Chemistry, Physics, Earth and Space, Life Science |
| ➗ **Math Lab** | `/learn/math-lab` | the math activities, in shelves: Number and Fractions, Algebra and Functions, Geometry and Measurement, Data and Probability |

- Each collection page has a search box, a grade filter (K-2, 3-5, 6-8, 9-12) and one card per activity: its art, name,
  grades and Topics.
- The two cards are new rows in a `COLLECTIONS` list in `server/learn.js`, not games. That keeps them out of Play's hero,
  featured and "popular" rows, as CLASS_TOOLS does for the noise meters.
- Teachers also see the two cards on Teaching tools (`/tools`, `server/routes/tools-home.js` toolCards), next to Fraction
  Lab, since that is the staff's own way in.
- **Kids at home too** (Decision 4): the two cards and every activity show on Play and Learn for kids and families,
  not only for teachers and their classes.
- A new Learn subject, `science` (🔬), joins `SUBJECTS`. Every science activity gets a `SHELF_INFO` row (subject,
  grades), and every math one is subject `math`. So they show under the Math and Science topics too, and nothing else
  needs a special case.

### 1b. The Hub: like every other activity

The Hub's Activities drawer lists them in its Teaching tools section as two groups, "🔬 Science" and "➗ Math
Lab", next to the Manipulatives groups (`server/routes/homeroom.js` catalog).

- **Search:** the drawer keeps one search box with no chips (docs/decisions.md "Hub: the Lessons drawer is search only").
  Each card's search words include its subject, grades, Topics and "science" or "math lab", so "grade 6 density",
  "science" and "atoms" all find them.
- **They are ordinary seed activities**, so the Hub's existing paths work with no new kinds:
  - hand out to desks (`homeroom-handouts.js`);
  - Open in Hub in a window (Hub windows: a teacher's play is a preview that never saves, and See it as a student shows
    the student's path);
  - assign with a due day;
  - put in a lesson-plan step.
- **On the board:** each activity's Explore screen works as a whole-class demo. The teacher drives it on the board while
  students watch; no hand-out is needed.

### 1c. The activity's own page: Topics and Sample learning goals

Every activity's page (and its Hub card's details) gets an **About** panel:

- **Topics:** 3-6 short topics (Molecules, Chemical formulas, Isomers...).
- **Sample learning goals:** 4-6 goals, each an "I can..." sentence a student understands. They are written from the
  standards, not from anywhere else.
- **Grades, minutes, standards** (NGSS performance expectations or Common Core ids) and **what it reads aloud**.

These live in each seed's JSON (`seed-games/<slug>.json`) as a new `about` field:
`{ topics: [], goals: [], standards: [], minutes }`, translated like the rest of the seed text. One renderer
(`server/views/activity-about.js`, new) draws it for the page, the Hub card and the collection card. The chat reads the
same field (section 4), so the three never disagree.

## 2. How they are built: one engine, many activities

Building 77 activities one by one would take years and look uneven. They are built on one engine and one art style,
then each activity is mostly data plus a small amount of its own code.

### 2a. The Lab kit (`labkit/`, new, beside `kit/` and `kit2/`)

A shared engine every activity uses:

- **Stage:** a scene with layers (background, workbench, objects, overlay), sized for phones and the board, with zoom.
  Built on Oomba Canvas (`public/vendor/oomba-canvas`) for 2D, and the self-hosted Three.js for activities that need
  real 3D (molecule shapes, orbits, crystal lattices, a 3D atom).
- **Parts:** draggable, snappable objects with physical properties (mass, charge, volume, temperature, bonds), keyboard
  moves and screen-reader names.
- **Physics and chemistry models**, each tested on its own: motion and forces, collisions, springs and pendulums, gases
  (particles), fluids and buoyancy, circuits (a nodal solver), waves (string and 2D ripple), light rays (refraction,
  lenses), fields (electric, magnetic, gravity), orbits, reactions and stoichiometry, solutions and pH, radioactive decay.
  Plus a molecule model of atoms, valence, bonds, formulas and VSEPR shapes.
- **Instruments:** ruler, stopwatch, thermometer, scale, voltmeter and ammeter, pH meter, protractor, probes, and a
  shared graph and data table (live plots, a table you can copy), all one look.
- **Lesson runner:** Explore / Challenge / Lesson; levels, stars and help modes from the shared code (never rebuilt
  per activity); progress saved through the usual save API; read aloud through `BRB.speak`; `BRB.asStudent` respected.
- **Accessibility:** every control is a real button or slider; a keyboard path for every drag; a short live description
  of the scene; reduced motion; 150% text; right-to-left languages.

### 2b. The art: "much better graphics"

One art direction for the whole section, in the Oomba look (the brand palette, rounded and friendly, Oomba's characters
as guides). Not a flat sim panel:

- **A lit workbench**, not a blank canvas. Each activity sits in a place: a lab bench, a harbor for density and
  buoyancy, a launch field for motion, an observatory for orbits.
- **Atoms and molecules are 3D**, soft-shaded, colored by element, and rotate with a finger. Electrons are drawn as
  clouds, with an orbit picture as an option.
- **Motion feels real:** easing, squash, particles, splashes, sparks on a closed circuit. All of it is off with reduced
  motion.
- **One icon and color set for instruments and graphs**, matching Figures and the Manipulatives.
- **A guide character** for each domain: a small Oomba creature in a lab coat for chemistry, and others for the rest.
  It gives the hints and reads the instructions.
- Art comes from the same art2d pipeline as Kit 2 (`kit2/art2d`, `kit2/pipeline`), checked by screenshot tests at phone,
  tablet and board sizes, light and dark.

### 2c. One activity = a small folder

`labkit/activities/<slug>/`: `scene.js` (its parts and model), `levels.json` (Challenge and Lesson), `about.json`
(Topics, goals, standards) and its art. A build step makes `seed-games/<slug>.html` and `.json`, as Kit 2 does. So a new
activity is mostly data, and the engine's tests cover the hard parts once.

## 3. Science and Math Lab in numbers

| Collection | Shelves | About how many |
|---|---|---|
| Science | Chemistry 16, Physics 28, Earth and Space 6, Life Science 6 | 56 |
| Math Lab | Number and Fractions 6, Algebra and Functions 8, Geometry and Measurement 3, Data and Probability 4 | 21 |

**Every activity is new** (the owner, 5 Dec: "I don't want you to reuse any activities that already exist. These should
all be new."):

- Neither collection lists an existing Oomba activity, even where one teaches the same topic (Fraction Lab, Fraction
  Factory, Balance Bridge, Algebra Builder, Scale Scout, Lantern Mix, Launch Lab, Keep Builder, Garden Count, Lily Hop).
  Those stay where they are.
- No new activity is a reskin of an existing one. Where the topic overlaps, the new activity has its own name and setting
  and its own way to play: Explore with instruments and models. For example, Equation Scale is a sandbox for equations
  with two unknowns, not Balance Bridge's missing numbers. A content review checks this in each wave.
- The Lab kit is new code. It may reuse Oomba's shared plumbing (save API, read aloud, help modes, Hub hand-out), never
  an existing activity's screens or levels.

## 4. The Oomba chat

The chat learns all of them through the same places it learns every activity, with no new kind of thing to know:

- **`server/services/companion-games.js` GAMES_META:** one entry per activity: subject (`science` is new; math stays
  math), grades, topics, standards (NGSS ids such as `MS-PS1-1`, or Common Core ids), minutes, and what it reads aloud.
  The chat's searchGames then finds "an activity on density for grade 6" and "something about circuits". It recommends,
  assigns (the one Assign card), opens in the Hub (Open in Hub) and puts them in lesson plans as it does any activity.
- **The about field (1c) is the source.** The chat's summary of an activity is its Topics and goals. A test walks every
  activity and fails if GAMES_META and the seed's `about` disagree, as `companion-trust.test.js` does for read aloud.
- **The system prompt** (`companion.js`) gets one line, not a list: science is a subject, and the Science and Math
  Lab collections are under Classroom tools and in the Hub's Teaching tools. The how-to "Use a science activity
  with my class" goes in `companion-help.js`, since a how-to is preferred over growing the prompt.
- **Vocabulary** (CLAUDE.md): the chat says "activity", never "game" or "sim". The collection is named by its card
  label (see Decision 1).
- **Lesson plans:** the lesson builder (`server/builder/lesson.js`) and `seed-lessons` can use them as steps. The
  Builder's guidance (`server/builder/prompt.js`) says what they do, so "make me a lesson plan on chemical reactions for
  grade 8" can use one.
- **Guard:** a new guidance-sync group `labs` watches `labkit/**` and the lab seeds, with the guidance it names
  (companion-games.js, companion.js, companion-help.js, prompt.js). `tests/unit/companion-knowledge.test.js` checks the
  new how-to's links and labels.

### 2d. Depth parity: how it is checked

Each activity folder has a `depth.json` written before it is built. It lists, in our own words:

- the screens the topic needs;
- on each screen, its controls, tools, representations and readouts.

That list is made by walking the library's simulation on the same topic as a checklist, then naming each item for what
it teaches. For example: "force arrows for weight, the spring's pull, friction and the total", not a copy of anyone's
layout.

- **The browser test** opens every screen and uses every item on the list. An item the activity doesn't have fails.
- **The review before an activity ships** compares the two side by side. Anything the simulation does that the activity
  doesn't goes on the list or gets a reason in `depth.json` ("left out: needs a microphone").
- **The cost.** Parity roughly doubles the work per activity. The engine (2a) carries most of it once: a screen switcher,
  the instruments, arrows, graphs and bar charts, used by every activity.

### 2e. Above parity: the audit (5 Dec 2026)

Greg: "Make sure you go through each course first before building and ensure we are above parity for our plans and
builds." Every built and planned activity was walked against the teacher guide and page of the library's simulation on
its topic. One report per activity is in `docs/plans/lab-parity/<slug>.md`: each reference screen as a checklist marked
have / partial / missing, the reference's goals and grades, what we add beyond it, and (for planned ones) a proposed
`depth.json`, model outline and challenge ideas.

| Activity | State | Short of parity | First fixes |
| --- | --- | --- | --- |
| Molecule Workshop | built | 4 missing, 10 partial | more elements and names, name families, formula questions, lone pairs |
| Atom Forge | built | 6 missing, 10 partial | challenge answers were on screen (bug); random question sets; fill in a symbol |
| Phase Station | built | 16 missing, 14 partial | phase-diagram marker and pressure bugs; real substances; pause and step |
| Spring Street | built | 26 missing, 15 partial | motion arrows, mystery planet, a Hooke's-law screen, springs in series and parallel |
| Slope Slide | built | 11 missing, 11 partial | keyboard and screen-reader gaps; random setups; more question types |
| Isotope Island, Reaction Kitchen, Leftover Lab, Density Dock, Buoyancy Bay, Gas Garage, Dissolve Diner, Salt and Sugar Splash, pH Patrol, Energy Workshop | planned | everything to plan | built from their reports, above parity from the start |

What every activity now gets, from the shell (`labkit/core/lab.js`):

- **Reset** on every screen and challenge: the screen as it opened.
- **The help modes** in every challenge: Guided moves on by itself the moment the goal is met and never counts a wrong
  try (at most 2 stars); On my own judges only on Check. The student picks; a lesson step can set `?mode=guided|own`.
- `leftOut` is never empty while a reference item is missing: each gap is built or given a reason.

- **An optional timer** (Time me): off unless the student turns it on; the time a challenge took and the best time, per
  player. It never changes stars or progress, so no one is timed who didn't choose it (Greg: "yes add the optional
  timer").

Decided with the audit: a reference's separate question screen becomes challenge kinds in our Challenge
flow; floating and sinking is a density test in Density Dock and a forces topic in Buoyancy Bay.

## 5. Checks every activity must pass before it ships

- An in-frame playthrough test, like the other seed activities: Explore loads clean, one Challenge level is won, one
  Lesson chapter saves progress.
- Phone and board screenshots; nothing cut off (en, de, ar); keyboard-only play.
- A model test: the physics or chemistry gives the right numbers for known cases (a 2 kg mass on a spring, the molarity
  of a known solution).
- A content review: every Topic and goal matches its standard, at the right grade, in plain words.
- The third-party-names test (section 0).
- Depth parity (2d): every screen and item in `depth.json` is reached by the browser test.

## 5a. Lessons from the pilot (5 Dec 2026)

Playing the pilot end to end as a teacher and a student found these. Each wave keeps them; `tests/unit/lab-registry.test.js`
checks the ones a test can, for every activity.

- **One list.** An activity is listed once: `labkit/activities.json` (its collection and order) and its `activity.json`
  (emoji, the chat's short words, teaches, search words, standards, what it reads aloud). `labkit/registry.js` feeds
  Learn, the Hub groups, GAMES_META, LAB_LINE, the lab-activity how-to and read aloud from it. Nothing is written twice.
- **Standards only from the activity.** Every standard is a real id and is in the seed's tags; the chat names standards
  only from searchGames.
- **Progress is honest.** Challenges passed out of all of them; done only when all are passed; a step locked to one
  challenge is 1 of 1 (the shell does this: never report progress any other way).
- **Start at.** Screens and challenges come from the seed's `lab` (the build writes it): give each screen and challenge
  a clear name, "Challenge", never "Level". At least six challenges.
- **Found by topic.** The subject, five topic tags or more and every grade in the tags, so Hub search and "More like this"
  find it next to its neighbours.
- **Its own icon** on cards and the student's To do.
- **Fits a Chromebook.** The browser test plays it at 1366 x 768 in the desk player; nothing cut off.
- **Saves at once.** Stars are flushed when a challenge is passed (the shell does this).
- **The collection page's words** (learn.hubs.science, learn.hubs.mathLab) are updated in the same PR when a wave adds
  new topics.
- **Depth parity.** A `depth.json` for every activity; its screens are the activity's.
- **The server ships the registry.** The Dockerfile copies `labkit/registry.js`, `labkit/activities.json` and
  `labkit/activities/`.

## 6. Order

Each step is one PR (or a few), with the Builder/chat guidance updated in the same PR (CLAUDE.md).

1. **The pilot, end to end (3 activities).**
   - The Lab kit's first version (stage, parts, molecule model, graph, lesson runner), the `about` field and renderer,
     the two Classroom tools cards and collection pages, the Hub groups, the chat entries, and the guard.
   - The pilot activities, each with depth parity (2d):
     - **Molecule Workshop** (chemistry, the topic of the screenshot), three screens:
       1. **One molecule:** kits of atoms and goal boxes to fill, one molecule each.
       2. **Several molecules:** boxes that need two or three of the same molecule, so coefficients and subscripts
          stay apart.
       3. **Free build:** every atom, unlimited.

       On every screen: a 3D view to turn, the name and formula, take a molecule apart, reset a kit, and 100+ named
       molecules.
     - **Spring Street** (physics), four screens:
       1. **Intro:** two springs, masses, the natural length and rest lines, a ruler, a stiffness dial, friction,
          gravity (planets and a custom value) and mystery masses.
       2. **Forces:** arrows for weight, the spring's pull, friction and the total, with their values.
       3. **Energy:** a bar chart of motion, spring, height and heat energy, and the height reference.
       4. **Lab:** a stopwatch, a trace of the bounce, any mass by a slider, and the period.
     - **Slope Slide** (math), four screens:
       1. **Slope:** two points, the rise and run triangle, and the slope worked out.
       2. **Slope and intercept:** set m and b, the line y = mx + b, keep lines to compare, and a point tool to read
          coordinates.
       3. **Point and slope:** a point and a slope, the line y - y1 = m(x - x1).
       4. **Line challenges:** six levels: graph a line from its equation, write the equation of a line, place points
          on a line.
   - The owner reviews the look and the feel here, before anything else is built.
2. **Chemistry** (15 more): atoms and isotopes, shapes and polarity, reactions and balancing, states and gases, density
   and buoyancy, solutions, acids and bases.
3. **Physics: motion, forces and energy** (about 12).
4. **Physics: electricity, magnetism, waves, light and sound** (about 14).
5. **Earth and Space, Life Science, and modern physics** (about 16).
6. **Math Lab** (the other 20).
7. **The polish pass:** the collection pages' order, featured activities, the chat audit on staging (ask it for an
   activity on every Topic), translations in every language.
8. **Grades 9-12** (Decision 3): deeper levels for the activities that reach high school, and the activities that
   only start at grade 9 (in section 7, those whose grades start at 9 or above).

The engine is the long pole. Once the pilot is right, each wave is mostly content and art.

## 7. Coverage checklist (internal: never shown in the product)

Each row is one Oomba activity. A row whose grades start at 9 or above is built in step 8 of section 6; the others are
built for K-8 first, and their 9-12 depth also comes in step 8. Its name is a working title, to be finalised with its
art. "Covers" names the topic
area of the free library it replaces, for this checklist only.

### 7a. Science

| Oomba activity (working title) | Covers | Grades |
|---|---|---|
| **Chemistry** | | |
| Molecule Workshop | atoms vs molecules, formulas, coefficients vs subscripts, isomers (Build a Molecule) | 5-10 |
| Atom Forge | protons, neutrons, electrons; elements, ions, charge, mass (Build an Atom) | 6-10 |
| Isotope Island | isotopes, atomic mass, abundance (Isotopes and Atomic Mass) | 8-12 |
| Shape Shifters | molecular geometry, VSEPR, lone pairs (Molecule Shapes, both) | 9-12 |
| Polarity Pull | electronegativity, polar bonds and molecules (Molecule Polarity) | 9-12 |
| Reaction Kitchen | balancing equations, conservation of mass (Balancing Chemical Equations) | 7-12 |
| Leftover Lab | limiting reactants, products and leftovers (Reactants, Products and Leftovers) | 8-12 |
| Phase Station | solid, liquid, gas; heating and cooling; phase changes (States of Matter, both) | 4-10 |
| Gas Garage | pressure, volume, temperature, particles; diffusion (Gas Properties, Gases Intro, Diffusion) | 6-12 |
| Density Dock | mass, volume, density, floating and sinking (Density) | 5-8 |
| Buoyancy Bay | buoyant force, displacement (Buoyancy, both) | 6-12 |
| Dissolve Diner | solutes, solvents, concentration, molarity, saturation (Concentration, Molarity) | 7-12 |
| Salt and Sugar Splash | dissolving, ions, conductivity (Sugar and Salt Solutions) | 6-12 |
| pH Patrol | acids, bases, the pH scale, strong and weak (pH Scale, both; Acid-Base Solutions) | 6-12 |
| Color Cuvette | absorbance, concentration, light (Beer's Law Lab) | 10-12 |
| Reaction Rush | reaction rates, collisions, equilibrium (Reactions and Rates, Reversible Reactions) | 9-12 |
| Energy Workshop | energy forms and transfer, heat (Energy Forms and Changes) | 3-8 |
| **Physics** | | |
| Push and Pull Park | net force, balanced forces, motion (Forces and Motion Basics) | 3-8 |
| Ramp Rally | friction, inclines, work (Friction, The Ramp) | 6-12 |
| Launch Field | projectiles, angle, range (Projectile Motion, Projectile Data Lab) | 8-12 |
| Swing Set | pendulums, period, gravity (Pendulum Lab) | 6-12 |
| Spring Street | springs, Hooke's law, elastic energy (Masses and Springs, both; Hooke's Law) | 6-12 |
| Skate Ramp | kinetic and potential energy, conservation (Energy Skate Park, both) | 6-12 |
| Bump Lab | momentum, collisions (Collision Lab) | 9-12 |
| Seesaw Balance | torque, balance, levers (Balancing Act) | 4-9 |
| Arrow Workshop | vectors, components, adding vectors (Vector Addition, both) | 9-12 |
| Moving Man Track | position, velocity, acceleration graphs (The Moving Man) | 8-12 |
| Pressure Pool | fluid pressure, depth, flow (Under Pressure, Fluid Pressure and Flow) | 7-12 |
| Gravity Garden | gravitational force, mass, distance (Gravity Force Lab, both) | 6-12 |
| Charge Corner | static electricity, charge transfer (Balloons and Static Electricity, John Travoltage) | 3-9 |
| Field Finder | electric charges and fields, Coulomb's law (Charges and Fields, Coulomb's Law) | 9-12 |
| Circuit Workshop | series and parallel circuits, current, voltage (Circuit Construction Kit DC, both) | 4-12 |
| Ohm's Workbench | Ohm's law, resistance in a wire (Ohm's Law, Resistance in a Wire) | 7-12 |
| Spark Store | capacitors, charge storage (Capacitor Lab, both) | 10-12 |
| Magnet Workshop | magnets, electromagnets, fields (Magnets and Electromagnets, Magnet and Compass) | 3-9 |
| Coil Lab | induction, generators (Faraday's Law, Generator) | 9-12 |
| Wave Rope | wave speed, amplitude, frequency (Wave on a String, Waves Intro) | 6-12 |
| Ripple Tank | interference, diffraction (Wave Interference) | 9-12 |
| Sound Studio | sound waves, pitch, loudness (Sound Waves) | 3-9 |
| Light Bender | refraction, reflection, prisms (Bending Light) | 7-12 |
| Lens Lab | lenses, mirrors, images (Geometric Optics, both) | 9-12 |
| Color Mixer | light, color vision, filters (Color Vision) | 3-9 |
| Hot Glow | blackbody, temperature and color (Blackbody Spectrum) | 9-12 |
| Photon Panel | the photoelectric effect (Photoelectric Effect) | 11-12 |
| Atom Light Show | atomic models, spectra (Models of the Hydrogen Atom, Rutherford Scattering) | 9-12 |
| **Earth and Space** | | |
| Orbit Studio | gravity and orbits, the Sun, Earth and Moon (Gravity and Orbits, My Solar System) | 5-12 |
| Kepler's Orbits | elliptical orbits, Kepler's laws (Kepler's Laws) | 9-12 |
| Greenhouse Glass | the greenhouse effect, climate (Greenhouse Effect, Molecules and Light) | 6-12 |
| Plate Puzzle | plate tectonics, crust, density, temperature (Plate Tectonics) | 6-9 |
| Isotope Clock | radioactive dating, half-life (Radioactive Dating Game) | 9-12 |
| Nucleus Builder | nuclei, decay, alpha and beta (Build a Nucleus, Alpha Decay, Beta Decay) | 9-12 |
| **Life Science** | | |
| Survival Meadow | natural selection, traits, environment (Natural Selection) | 6-12 |
| Gene Factory | gene expression, DNA to protein (Gene Expression Essentials) | 9-12 |
| Nerve Line | neurons, signals (Neuron) | 9-12 |
| Membrane Gate | diffusion, membranes, channels (Membrane Transport) | 9-12 |
| Food Web Pond | ecosystems, energy flow (a new topic: NGSS MS-LS2) | 5-8 |
| Cell City | cell parts and what they do (a new topic: NGSS MS-LS1) | 5-8 |

### 7b. Math Lab

All 21 are new. None reuses or lists an existing Oomba activity.

| Oomba activity (working title) | Covers | Grades |
|---|---|---|
| Fraction Bakery | unit fractions, parts of a whole and of a set, fractions on a line (Fractions: Intro) | 2-4 |
| Fraction Pizza Shop | equal fractions, mixed numbers, matching (Fractions: Equality, Mixed Numbers; Fraction Matcher; Build a Fraction) | 3-6 |
| Ten Frame Treehouse | counting, make ten, adding within 20 (Make a Ten, Counting) | K-1 |
| Box Packer | volume with unit cubes, length x width x height (a new topic: Common Core 5.MD.C) | 5-6 |
| Number Line Trail | integers, distance, operations on a number line (Number Line: Integers, Distance, Operations) | 4-8 |
| Area Garden | area models for multiplication, decimals and algebra (Area Model: all four; Area Builder) | 3-9 |
| Number Play Pond | numbers to 20, comparing, number pairs (Number Play, Number Compare) | K-2 |
| Arithmetic Arcade | multiplication facts, factors (Arithmetic) | 2-5 |
| Expression Market | expressions, like terms (Expression Exchange) | 6-9 |
| Equation Scale | equations with one and two unknowns (Equality Explorer, all three) | 6-9 |
| Function Machine | inputs, outputs, rules (Function Builder, both) | 4-10 |
| Slope Slide | lines, slope, intercept (Graphing Lines, Graphing Slope-Intercept) | 7-10 |
| Parabola Park | quadratics, vertex, roots (Graphing Quadratics) | 9-12 |
| Rate Ranch | unit rates, ratios, proportion (Unit Rates, Ratio and Proportion, Proportion Playground) | 6-7 |
| Share and Balance | mean as fair share and balance point (Mean: Share and Balance) | 6 |
| Spread Studio | center and spread, mean, median, mean absolute deviation (Center and Variability) | 6-7 |
| Drop Board | probability, binomial distribution (Plinko Probability) | 7-12 |
| Best Fit | regression, correlation, curve fitting (Least-Squares Regression, Curve Fitting) | 8-12 |
| Unit Circle Tour | trig functions and the unit circle (Trig Tour) | 10-12 |
| Shape Builder | quadrilaterals and their properties (Quadrilateral) | 3-8 |
| Rate of Change Rider | derivatives and integrals as graphs (Calculus Grapher) | 11-12 |

## 8. Decisions (Greg, 5 Dec 2026)

1. **The card is "Math Lab"**, not "Math Mini-Games": it matches "Science" and the rule that a playable thing is never a
   "game" (CLAUDE.md; docs/decisions.md "Teachers say activities (30 Nov 2026)"). The chat says "the Math Lab
   collection", and "activity" for each one. Greg: "Math labs works", then "Math Lab".
2. **Where the two cards show: all three places in 1a.** That is the Learn page's Classroom tools section, Teaching
   tools for staff, and the Hub's Teaching tools section. Greg: "Yes this works".
3. **Grades: to grade 8 first.** Every activity is built for K-8 depth in waves 1-6. The 9-12 depth (and the activities
   that only start at grade 9) comes after them, in step 8 of section 6. Greg: "Agreed".
4. **Kids at home too.** Both collections and every activity show on Play and Learn for kids and families, as the other
   activities do, not only for teachers and their classes (1a). Greg: "Kids at home too".
5. **Live versions: after the build.** Not in this plan. To revisit once the collections are built. Greg: "Let's
   revisit the live part after the build".
6. **Depth parity is the rule.** Every activity is at least as deep as the library's simulation on the same topic: its
   screens, controls, tools and representations (section 0, 2d). Greg asked "Are these games as extensive as the ones
   in phet?", then "Yes make depth parity the rule".

## 9. Builder and chat guidance (CLAUDE.md)

Every PR in section 6 says whether the guidance changes and updates it in the same PR:

- `companion-games.js` and `companion.js` (searchGames and the prompt's one line);
- `companion-help.js` (the how-to);
- `server/builder/prompt.js` and `lesson.js` (lesson plans can use them);
- the new `labs` guidance-sync group.

The words stay activity, lesson plan and worksheet. Guidance never sends a teacher to another page to show one to the
class: it opens in the Hub.
