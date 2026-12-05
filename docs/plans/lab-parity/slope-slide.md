# Depth parity: Slope Slide (built) vs graphing-lines and graphing-slope-intercept

Internal checklist (plan section 7: never shipped). Read-only audit of
`labkit/activities/slope-slide/{activity.js,strings.js,activity.json,depth.json,activity.css}`, `labkit/models/line.js`,
`seed-games/slope-slide.json`, `labkit/core/lab.js`. Line numbers are `activity.js` unless another file is named.

Marks: **HAVE** (cited), **PARTIAL**, **MISSING** (not there and no reason in `depth.json`, whose `leftOut` is `[]`).
*(sim)* marks an item on the reference's screen that the guide's flattened text does not spell out; verify by eye.

Our screens: Slope (`slope`), Slope and intercept (`intercept`), Point and slope (`point`), plus 8 challenges in the Lab
shell. The plan (section 6) named a fourth screen "Line challenges: six levels"; the shell's Challenges view plays that
part.

---

## 1. Reference A: graphing-lines (4 screens)

### A1. Slope screen

| Item | Mark | Ours / note |
|---|---|---|
| Two points to drag; the line through them | HAVE | handles P, Q 99, drag 143-170, snap to the grid 125 |
| Slope formula shown with the two points' numbers | HAVE | "slope = (y2 - y1) ÷ (x2 - x1)" worked out, 371-376 |
| Hide the slope formula | MISSING | the equation and working panel is always shown (329-332); no toggle |
| Change the coordinates from within the formula | HAVE | x1, y1, x2, y2 number boxes, 337-341 (in the side panel, not inside the formula) |
| Undefined slope for a vertical line, clearly marked | HAVE | "x = c" 48 and the "run is 0 ... undefined" line, 374 / strings.js 31 |
| Save a line to compare | MISSING | Keep is built only for the other two screens (349-353: `mode === 'slope'` gets the sled instead) |
| Erase saved lines | MISSING (on this screen) | as above |
| Point tool to read integer coordinates | HAVE | point checker, toggle 358, off by default here (103) |
| Two point tools *(sim)* | PARTIAL | one checker only (`tool`, 102) |
| Rise/run shown on the graph *(sim)* | HAVE | triangle 277-287, toggle 356 |
| Grid -10..10 | HAVE | `N = 10`, 10 |
| Keyboard | HAVE | 1/2 picks a point, arrows move it, 185-195 |

### A2. Slope-intercept screen

| Item | Mark | Ours / note |
|---|---|---|
| Simplified equation of the line | HAVE | stacked fractions, lowest terms, 29-52; `line.js:8-13` |
| Drag the slope point | HAVE | handle at (run, b + rise), 115, 165 |
| Drag the intercept point along the y-axis | HAVE | 165; key moves only up/down, 193 |
| Change slope and intercept from the equation | PARTIAL | rise, run and b number boxes in the side panel (343-345), not editable inside the equation itself |
| Reference lines y = x and y = -x | MISSING | |
| Save lines / erase them | HAVE | Keep (up to 4, 135-140), Clear kept lines 352, list with equations 384 |
| Point tool | HAVE | on by default here, 103 |
| Undefined slope handling | HAVE (differently) | run 0 is refused with a toast, 130 (this form cannot write a vertical line, correctly) |

### A3. Point-slope screen

| Item | Mark | Ours / note |
|---|---|---|
| Drag the point; it shows inside the equation | HAVE | handle A 101/167; y - y1 = m(x - x1) 54-61 |
| Change the point and slope from the equation | PARTIAL | rise, run, x1, y1 boxes in the panel (343-346), not inside the equation |
| Drag the slope point | HAVE | 167 |
| Save lines | HAVE | Keep works here too (349-353) |
| Point tool | HAVE | 103 |
| Reference lines y = x, y = -x *(sim)* | MISSING | |
| The same line in slope-intercept form | HAVE (extra) | "The same line: y = ..." 381 |

### A4. Line game (6 levels; random within a level, harder each level)

| Item | Mark | Ours / note |
|---|---|---|
| Set the slope (on the graph) | HAVE | "Slope 2", "Downhill" (429-432) |
| Set the slope (in the equation) | PARTIAL | number boxes exist on Slope, but no challenge asks for it through the equation |
| Set the y-intercept | PARTIAL | only inside "Graph it" (433); no intercept-only challenge |
| Set the point (point-slope) | MISSING | |
| Graph the line from a slope-intercept equation | HAVE | "Graph it", "A fraction slope" (433-436) |
| Graph the line from a point-slope equation | PARTIAL | "Through a point" (445) gives the point and slope in words, not as an equation |
| Make the equation (slope-intercept) from a graph | HAVE | "Write the equation" (437-444), typed m and b, fractions or decimals (`line.js:61-69`) |
| Make the equation (point-slope) from a graph | MISSING | |
| Put points on a line | HAVE | "On the line" (447-452), 3 points |
| Random challenges within a level | MISSING | every challenge is one fixed setup |
| Several challenges per level, difficulty rising level by level | MISSING | one item per challenge; 8 challenges |
| Score / timer / best time *(sim)* | PARTIAL | stars (3/2/1 from misses and hints, `lab.js:356`); no timer |
| Show the answer after tries *(sim)* | PARTIAL | Hint button instead (`lab.js:365`) |
| Level choice | HAVE | Challenges list, any order |

## 2. Reference B: graphing-slope-intercept (2 screens)

### B1. Slope-intercept screen

| Item | Mark | Ours / note |
|---|---|---|
| Simplified equation | HAVE | as A2 |
| Drag slope point / intercept point | HAVE | as A2 |
| Point tool for integer coordinates | HAVE | |
| Change slope and intercept from the equation | PARTIAL | panel boxes |
| Save lines to compare | HAVE | |
| Reference lines y = x, y = -x | MISSING | |

### B2. Game (4 levels)

| Item | Mark | Ours / note |
|---|---|---|
| Levels 1-2: set the slope, by equation or graph | PARTIAL | by graph only |
| Levels 1-2: set the y-intercept, by equation or graph | PARTIAL | inside "Graph it" only |
| Levels 3-4: make the equation | HAVE | "Write the equation" |
| Levels 3-4: graph the line | HAVE | |
| Levels 3-4: put points on the line | HAVE | |
| Random within a level | MISSING | (same gap as A4, counted once) |

---

## 3. Learning goals and grades

Reference grades: both **Middle school - University**. Ours: `activity.json` **7-8**; the plan's table (7b) says
**7-10**. Our standards: 8.EE.B.5, 8.EE.B.6, 8.F.A.3, 8.F.B.4, 7.RP.A.2.

| Reference goal | Covered? |
|---|---|
| A: explain how a graphed line's slope is computed | Yes: goal 1, worked formula |
| A: graph from slope-intercept or point-slope form | Slope-intercept yes; point-slope partly (no challenge gives the equation) |
| A: write slope-intercept or point-slope form from a graph | Slope-intercept yes; **point-slope no** |
| A: predict how changing the equation changes the line | Partly: live, but no "predict first" challenge |
| B: graph from slope-intercept | Yes |
| B: write slope-intercept from a graph | Yes |
| B: predict how changing the values changes the line | Partly |
| B: predict how changing the line changes the equation | Partly (the live equation shows it; no challenge) |

Our own standards, checked against what is in the activity (above parity matters here, since the standards are ours):

- **8.EE.B.6** (similar slope triangles give the same slope): **PARTIAL**. One rise/run triangle; nothing shows two
  triangles on one line, or that any two points give the same slope.
- **8.EE.B.5** (proportional relationship, unit rate as slope; compare two represented differently): **PARTIAL**. No
  proportional (b = 0) story, no unit rate, no table or second representation.
- **7.RP.A.2** (decide whether a relationship is proportional, through the origin): **PARTIAL**. Nothing asks it.
- **8.F.B.4** (build a function from two points, a table or a description; read rate of change and start value):
  **PARTIAL**. Two points yes; no table or word context.
- **8.F.A.3** (linear vs non-linear): **MISSING**. No non-linear contrast.
- Grades 9-10 (the plan's range): F-IF.C.7a, F-LE.A.2, A-CED.A.2, **G-GPE.B.5** (parallel and perpendicular slopes):
  parallel yes, **perpendicular missing**.

## 4. Our extras

- The sled: slides down the line, faster on steeper lines (288-318), with spoken "gentle/steep" (strings.js 51-54).
- The slope worked out step by step, and a direction phrase (up, down, flat, straight up) on every screen (370-380).
- Point-slope shown with its slope-intercept twin (381).
- Typed answers accept whole numbers, fractions and decimals (`line.js:61`).
- The point checker ticks and announces when it is on the line (268-274, 182); marks turn green on the line (267).
- "Parallel" challenge (453); stacked fractions everywhere; axis numbers toggle (357).
- Keyboard handles, screen-reader announcements, read aloud, stars, lessons (chapter, lock), Hub and progress.

## 5. Accessibility gaps found in the code

- The point checker moves only by pointer (149, 155); `key()` (185-195) moves handles only. **Needs keys or boxes.**
- Marks ("On the line", 447) are placed only by pointer (150, 174-180): **that challenge cannot be done by keyboard.**
- "Write the equation" (437) hides the equation; the red line's two points are canvas dots with no text, so a
  screen-reader user has nothing to count from. **Needs the points spoken or listed.**
- The grid's `label` describes the screen but not the current line's points; a "Describe the graph" readout would help.

---

## 6. To be above parity (prioritised)

1. **Keep lines on the Slope screen**, and a **second point checker**. **S**
2. **Reference lines y = x and y = -x** (toggles on the two equation screens). **S**
3. **Hide the equation / hide the working** toggles (lets a teacher ask "predict the equation" from the graph). **S**
4. **Keyboard for the point checker and for marks** (arrow keys move a cursor; Enter places or removes a mark), and
   speak the target points in "Write the equation". Fixes real gaps. **S**
5. **Random challenges**: each challenge draws new numbers on every try (seeded), with a "Another one" button, so a
   challenge can be replayed like the ref's levels. **M**
6. **Missing challenge types**: set the intercept only; set the point (given y - y1 = m(x - x1)); graph from a written
   point-slope equation; write the point-slope equation from a graph (typed x1, y1, m); set the slope by typing into the
   equation. **M**
7. **Edit inside the equation**: tap a number in y = mx + b or y - y1 = m(x - x1) to change it (up/down buttons, keys).
   **M**
8. **Challenge sets**: group into six sets of increasing difficulty, 4-6 items each, stars per set (or keep 8+ single
   challenges and add 6+ new ones; the shell needs no change for that). **M**
9. **Similar triangles** (8.EE.B.6): a "Move the triangle" option that slides the rise/run triangle along the line and
   lets a second, bigger triangle be drawn, both showing the same ratio. **S**
10. **Proportional and unit-rate screen** (8.EE.B.5, 7.RP.A.2): a story line (cost per item, distance per minute) with a
    table of values and the graph together; "Is it proportional?" (through the origin); compare two rates given in
    different forms. A fourth screen "Rate of change". **L**
11. **Perpendicular lines** (G-GPE.B.5): a "turn a quarter" button that keeps a line and shows its perpendicular, slopes
    as negative reciprocals; a challenge. **S**
12. **Table of values** under the graph on the equation screens (x from -3 to 3, y worked out), linking to 8.F.B.4. **S**
13. **Linear vs non-linear** (8.F.A.3): a challenge set of tables and graphs to sort. **M**
14. **Standard form** Ax + By = C as a third equation view for grades 9-10. **M**
15. **Timer option** for the challenges (off by default). **S**
16. **Help modes** Guided / On my own in the Lab shell (plan section 0). **M** (shell-wide)
17. **Reset** on every screen (`lab.reset` string exists, unused). **S**
18. **depth.json**: add the items built above, and `leftOut` reasons for any ref item we choose not to build. **S**

## Tally

MISSING 11, PARTIAL 11 (counted over the tables in sections 1-2). Standards (section 3): 2 MISSING (8.F.A.3; perpendicular for G-GPE.B.5), 4 PARTIAL (8.EE.B.5, 8.EE.B.6, 7.RP.A.2, 8.F.B.4). Accessibility: 3 code gaps (section 5).
