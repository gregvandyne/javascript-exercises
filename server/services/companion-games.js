// The official games as Oomba, the teaching companion, can find them (services/companion.js searchGames): a small curated
// list of what each one teaches, for which grades, the standards it practices and about how long a class round takes.
// Grades: 0 is kindergarten. Standards are Common Core (CCSS) ids where a game practices them (seeded from the Number
// Quest unit mappings in each game's notes: seed-games/<slug>.json) or a short topic name where there is none (CS, ELA
// skills without one id). minutes: about how long one round or chapter takes in class. live: it is a live class game.
// Only games in this list are offered; a game missing from the games table (not seeded here) is left out. Every game on
// the Learn shelf (learn.js SHELF_INFO) is in it (tests/unit/companion-audit7b.test.js walks them all).
// aloud: what the game reads aloud to students, from its own data (its notes and its code: BRB.speak, the kit's say and
// its how-to card's Read to me); none: it reads nothing aloud. The chat answers from it (searchGames readAloud), never
// "I can't confirm it reads aloud" (the recheck on staging 1a767ee). tests/unit/companion-trust.test.js walks every game
// against its seed.
import { LABS } from '../../labkit/registry.js';

// The Science and Math Lab activities come from their registry (labkit/registry.js: each activity.json's search words,
// standards and aloud), so the chat and the activity never disagree (the pilot playthrough, 5 Dec 2026).
const LAB_META = LABS.map(l => ({ slug: l.slug, subject: l.subject, grades: l.grades, topics: l.search, standards: l.standards, minutes: l.minutes, aloud: l.aloud }));
export const GAMES_META = Object.freeze([
  { slug: 'fraction-factory', subject: 'math', grades: [3, 5], topics: ['fractions', 'number line', 'equivalent fractions', 'adding fractions', 'equal parts'], standards: ['3.NF.A.1', '3.NF.A.2', '3.NF.A.3', '4.NF.A.1', '4.NF.A.2', '4.NF.B.3', '5.NF.A.1'], minutes: 10, aloud: 'the host\'s lines (the instructions and the feedback)' },
  // Fraction Lab (seed-games/fraction-lab.json): fractions you can see, grades 3-5 like its Learn shelf; it reads nothing aloud.
  { slug: 'fraction-lab', subject: 'math', grades: [3, 5], topics: ['fractions', 'fraction of a number', 'equal groups', 'equal shares', 'unit fractions', 'multiplying fractions', 'mixed numbers', 'area model'], standards: ['3.NF.A.1', '4.NF.B.4', '5.NF.B.4'], minutes: 10 },
  ...LAB_META,
  { slug: 'mistake-hunt', subject: 'ela', grades: [2, 8], topics: ['proofreading', 'grammar', 'spelling', 'punctuation', 'editing'], standards: ['L.2.2', 'L.3.2', 'L.4.2', 'L.5.2'], minutes: 10 },
  { slug: 'balance-bridge', subject: 'math', grades: [1, 2], topics: ['equal sign', 'missing number', 'addition', 'subtraction', 'equations'], standards: ['1.OA.D.7', '1.OA.D.8', '1.OA.A.1', '2.OA.A.1', '2.OA.C.3', '2.OA.C.4'], minutes: 10, aloud: 'every instruction, by itself' },
  { slug: 'crate-stacker', subject: 'math', grades: [1, 1], topics: ['place value', 'tens and ones', 'compare numbers', 'two-digit numbers'], standards: ['1.NBT.A.1', '1.NBT.B.2', '1.NBT.B.3', '1.NBT.C.4', '1.NBT.C.5'], minutes: 10, aloud: 'every instruction, by itself' },
  { slug: 'garden-count', subject: 'math', grades: [0, 0], topics: ['counting', 'count to 20', 'more and fewer', 'compare', 'ten frame'], standards: ['K.CC.A.1', 'K.CC.B.4', 'K.CC.B.5', 'K.CC.C.6', 'K.CC.C.7', 'K.NBT.A.1'], minutes: 10, aloud: 'every instruction, by itself' },
  { slug: 'lily-hop', subject: 'math', grades: [0, 1], topics: ['addition', 'subtraction', 'number partners', 'make ten'], standards: ['K.OA.A.1', 'K.OA.A.2', 'K.OA.A.3', 'K.OA.A.4', '1.OA.B.3', '1.OA.C.6'], minutes: 10, aloud: 'every instruction, by itself' },
  { slug: 'rocket-supply', subject: 'math', grades: [2, 2], topics: ['place value', 'hundreds tens and ones', 'three-digit numbers', 'expanded form', 'skip counting'], standards: ['2.NBT.A.1', '2.NBT.A.2', '2.NBT.A.3', '2.NBT.A.4', '2.NBT.B.5', '2.OA.B.2'], minutes: 10, aloud: 'every instruction, by itself' },
  { slug: 'kitchen-rush', subject: 'math', grades: [1, 3], topics: ['measuring', 'length', 'ruler', 'units', 'telling time', 'time to the half hour'], standards: ['1.MD.A.2', '1.MD.B.3', '2.MD.A.1', '2.MD.C.7', '3.MD.A.1'], minutes: 10, aloud: 'every instruction, by itself' },
  // Time Master (chat audit 7b: "a telling-time game for K-2" found none): telling time, clocks and elapsed time in two
  // bands (K-2, 3-5), as its Learn shelf (learn.js SHELF_INFO 'time-master' K-5) and its seed's tags say. bands: the
  // grade bands it is made in, so a K-2 request's card names K-2, not K-5 (the recheck on staging f4e39a2).
  { slug: 'time-master', subject: 'math', grades: [0, 5], bands: [[0, 2], [3, 5]], topics: ['telling time', 'time', 'clocks', 'analog clock', 'digital clock', 'o\'clock', 'half past', 'quarter past', 'elapsed time', 'am and pm', 'schedule'], standards: ['1.MD.B.3', '2.MD.C.7', '3.MD.A.1', '4.MD.A.2'], minutes: 10, aloud: 'every line, by itself: Time Bot reads the instructions, the problems and the feedback' },
  { slug: 'shape-hunt', subject: 'math', grades: [0, 1], topics: ['shapes', '2d shapes', '3d shapes', 'circle', 'triangle', 'cube'], standards: ['K.G.A.1', 'K.G.A.2', 'K.G.A.3', '1.G.A.1'], minutes: 8, aloud: 'every instruction, by itself' },
  { slug: 'keep-builder', subject: 'math', grades: [5, 6], topics: ['area', 'volume', 'triangles', 'trapezoids', 'fractional edges'], standards: ['5.MD.C.5', '6.G.A.1', '6.G.A.2'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'lantern-mix', subject: 'math', grades: [6, 6], topics: ['ratios', 'equivalent ratios', 'ratio table', 'tape diagram'], standards: ['6.RP.A.1', '6.RP.A.3'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'scale-scout', subject: 'math', grades: [7, 7], topics: ['proportional relationships', 'constant of proportionality', 'ratios', 'scale'], standards: ['7.RP.A.2'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'sky-lines', subject: 'math', grades: [7, 8], topics: ['slope', 'rate of change', 'linear functions', 'rise over run'], standards: ['8.EE.B.5', '8.EE.B.6', '8.F.B.4'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'machine-line', subject: 'math', grades: [6, 7], topics: ['expressions', 'variables', 'writing expressions', 'evaluating expressions'], standards: ['6.EE.A.2', '6.EE.B.6', '7.EE.A.1'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'sub-zero', subject: 'math', grades: [6, 7], topics: ['negative numbers', 'integers', 'number line', 'temperature'], standards: ['6.NS.C.5', '6.NS.C.6', '7.NS.A.1'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'launch-lab', subject: 'math', grades: [6, 7], topics: ['statistics', 'data', 'mean', 'median', 'probability'], standards: ['6.SP.B.5', '7.SP.C.5'], minutes: 15, aloud: 'every instruction, by itself' },
  { slug: 'data-detective', subject: 'math', grades: [3, 5], topics: ['data', 'charts', 'tables', 'graphs', 'evidence'], standards: ['3.MD.B.3', '4.MD.B.4', '5.MD.B.2'], minutes: 12, aloud: 'Dot\'s lines, the case files and the learn cards' },
  { slug: 'algebra-builder', subject: 'math', grades: [6, 9], topics: ['algebra', 'algebra tiles', 'equations', 'solve for x', 'multiplying binomials'], standards: ['6.EE.B.7', '7.EE.B.4', 'A.APR.A.1'], minutes: 15 },
  { slug: 'arithmetic-lab', subject: 'math', grades: [4, 6], topics: ['long division', 'multiplication', 'column addition', 'standard algorithm'], standards: ['4.NBT.B.5', '4.NBT.B.6', '5.NBT.B.5', '5.NBT.B.6', '6.NS.B.2'], minutes: 12, aloud: 'each step\'s question, when the student taps its speaker button' },
  { slug: 'sum-racer', subject: 'math', grades: [1, 5], topics: ['math facts', 'addition', 'subtraction', 'times tables', 'division'], standards: ['1.OA.C.6', '2.OA.B.2', '3.OA.C.7'], minutes: 5 },
  { slug: 'sum-spotter', subject: 'math', grades: [1, 4], topics: ['mental math', 'addition', 'sums', 'times tables'], standards: ['1.OA.C.6', '2.OA.B.2', '3.OA.C.7'], minutes: 5, aloud: 'the how-to card, when the student taps Read to me' },
  { slug: 'tug-of-math', subject: 'math', grades: [1, 8], topics: ['math facts', 'addition', 'subtraction', 'multiplication', 'two teams'], standards: ['2.OA.B.2', '3.OA.C.7'], minutes: 5 },
  { slug: 'sudoku', subject: 'math', grades: [1, 8], topics: ['logic', 'number puzzle', 'reasoning'], standards: ['MP.1'], minutes: 10, aloud: 'How to play, when the student taps Read it to me' },
  { slug: 'word-trail', subject: 'ela', grades: [0, 2], topics: ['sight words', 'reading', 'phonics', 'early reading'], standards: ['RF.K.3', 'RF.1.3', 'RF.2.3'], minutes: 8, aloud: 'every word, sentence and instruction, by itself' },
  { slug: 'shark-plank', subject: 'ela', grades: [0, 2], topics: ['spelling', 'letters', 'early reading', 'hangman'], standards: ['RF.K.2', 'RF.1.2', 'L.1.2'], minutes: 5, aloud: 'the word, so students who are just learning to read can play' },
  { slug: 'word-hunt', subject: 'ela', grades: [1, 8], topics: ['word search', 'spelling', 'vocabulary', 'themes', 'your own word list'], standards: ['L.2.2', 'L.3.2'], minutes: 10, aloud: 'the words to find, when the student taps Read to me' },
  { slug: 'word-peek', subject: 'ela', grades: [3, 8], topics: ['vocabulary', 'spelling', 'guess the word'], standards: ['L.3.2', 'L.4.2'], minutes: 5, aloud: 'the word' },
  { slug: 'crossword', subject: 'ela', grades: [2, 8], topics: ['vocabulary', 'definitions', 'spelling', 'your own word list'], standards: ['L.3.4', 'L.4.4', 'L.5.4'], minutes: 15 },
  { slug: 'flashcards', subject: 'ela', grades: [0, 8], topics: ['flashcards', 'vocabulary', 'sight words', 'high-frequency words', 'heart words', 'math facts', 'study', 'review', 'any subject', 'your own word list', 'states and capitals'], standards: ['L.3.4', 'L.4.6', 'RF.K.3', 'RF.1.3'], minutes: 10, aloud: 'each card on a tap of Read aloud: the word or its sentence, never the sounds under the word ("Sounds:", "Heart part:"); a ready-made or a teacher\'s set with the AI voice, a student\'s own set with the device\'s voice' },
  { slug: 'doodle-hoot', subject: 'ela', grades: [0, 5], topics: ['vocabulary', 'drawing', 'spelling', 'draw and guess'], standards: ['L.1.5', 'L.2.5'], minutes: 10, live: true },
  { slug: 'typing-zoo', subject: 'computer science', grades: [1, 8], topics: ['typing', 'keyboarding', 'touch typing', 'keyboard', 'home row', 'computer skills'], standards: ['keyboarding'], minutes: 10, aloud: 'each lesson\'s intro and the feedback' },
  { slug: 'loop-lab', subject: 'music', grades: [2, 8], topics: ['music', 'beats', 'rhythm', 'loops', 'sequencer', 'make music', 'composition'], standards: ['music'], minutes: 10 },
  { slug: 'atlas-quest', subject: 'social studies', grades: [3, 8], topics: ['geography', 'countries', 'flags', 'capitals', 'world map', 'your own geography quiz', 'blank maps', 'printable worksheet'], standards: ['geography'], minutes: 10, aloud: 'a country\'s card, when the student opens it' },
  { slug: 'atlas-quest-live', subject: 'social studies', grades: [3, 8], topics: ['geography', 'countries', 'flags', 'capitals', 'map'], standards: ['geography'], minutes: 10, live: true },
  { slug: 'code-isle', subject: 'computer science', grades: [4, 8], topics: ['coding', 'javascript', 'loops', 'functions', 'programming'], standards: ['CSTA 1B-AP-10', 'CSTA 2-AP-12'], minutes: 15, aloud: 'each level\'s story and goal, when the student taps its read-aloud button' },
  { slug: 'robo-route', subject: 'computer science', grades: [2, 5], topics: ['coding', 'blocks', 'loops', 'conditionals', 'sequencing'], standards: ['CSTA 1A-AP-10', 'CSTA 1B-AP-10'], minutes: 12, aloud: 'the guide\'s lines and the learn cards' },
  { slug: 'packet-post', subject: 'computer science', grades: [3, 6], topics: ['internet', 'networks', 'packets', 'routers'], standards: ['CSTA 1B-NI-04'], minutes: 12, aloud: 'the how-to card when the student taps Read to me, and the guide\'s lines' },
  { slug: 'trick-inbox', subject: 'computer science', grades: [3, 6], topics: ['online safety', 'phishing', 'cybersecurity', 'trick messages'], standards: ['CSTA 1B-NI-05'], minutes: 10, aloud: 'the how-to card, when the student taps Read to me' },
  { slug: 'escape-the-post-office', subject: 'computer science', grades: [3, 6], topics: ['cybersecurity', 'ciphers', 'escape room', 'routing'], standards: ['CSTA 1B-NI-05'], minutes: 20, aloud: 'the how-to card, when the student taps Read to me' },
  { slug: 'inside-the-machine', subject: 'computer science', grades: [3, 6], topics: ['computers', 'hardware', 'software', 'binary', 'troubleshooting'], standards: ['CSTA 1B-CS-01', 'CSTA 1B-CS-03'], minutes: 12, aloud: 'the guide\'s lines and the intros' },
  { slug: 'brain-board', subject: 'any', grades: [2, 12], topics: ['quiz', 'review', 'teams', 'your own questions'], standards: [], minutes: 15, live: true },
  { slug: 'quest-race', subject: 'any', grades: [2, 12], topics: ['quiz', 'review', 'race', 'your own questions'], standards: [], minutes: 10, live: true },
  { slug: 'question-battle', subject: 'any', grades: [2, 12], topics: ['quiz', 'review', 'boss battle', 'your own questions'], standards: [], minutes: 10, live: true },
  { slug: 'would-you-rather-live', subject: 'any', grades: [0, 12], topics: ['discussion', 'vote', 'warm-up', 'talk'], standards: ['SL.2.1', 'SL.4.1'], minutes: 5, live: true },
  { slug: 'popcorn-hush', subject: 'classroom', grades: [0, 8], topics: ['noise meter', 'quiet', 'voice level'], standards: [], minutes: 5 },
  { slug: 'castle-clash', subject: 'any', grades: [2, 12], topics: ['chess', 'strategy', 'logic'], standards: ['MP.1'], minutes: 15 },
]);
