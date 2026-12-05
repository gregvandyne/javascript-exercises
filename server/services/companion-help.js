// Oomba companion: how to do things on the site, step by step, with links (docs/decisions.md "Oomba companion: how-to
// answers with links, Create class and Copy"). The one source of truth for the companion's how-to answers: every page
// a step links to is a real route (tests/unit/companion-help.test.js opens each one as a teacher and expects 200) and
// every button a step names is a real label (a locale key the page's own code uses, in all 13 languages). The AI gets
// the steps from the howTo tool with the teacher's own links filled in, and may only show links a tool gave it.
import * as S from './schools.js';
import * as D from './dash.js';
import { enabled as gcOn } from './gclassroom.js';
import { liveOn } from './classlive-sessions.js';
import { canHost } from './classlive-access.js';
import { mayAssignGrammarLab } from './grammar-lab-access.js';
import { tFor, teacherT } from '../i18n/index.js';
import { canUse as hubOn } from './homeroom.js';
import { fluencyFor } from './reading-fluency.js';
import { hubWindowsFor } from './hub-windows.js';
import { config } from '../config.js';

import { filterAsync, someAsync } from '../db/each.js';
import { LABS } from '../../labkit/registry.js';
/** A collection's lab activities by name, for the lab-activity how-to ("Molecule Workshop and Spring Street"). */
const labNames = c => { const n = LABS.filter(l => l.collection === c).map(l => l.title); return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n.join(''); };

/** The site's own address, as a teacher types it: oomba.ai on production, the staging host on staging. */
const site = () => { try { return new URL(config.publicUrl).host.replace(/^www\./, ''); } catch { return 'oomba.ai'; } };

/** The pages a step can link to. A path's :class is one of the teacher's classes, :school one of their schools. */
export const PAGES = Object.freeze({
  classes: '/teach?all=1',
  class: '/class/:class',
  // a class's Hub (every teacher Homeroom lets in: docs/decisions.md "The Hub is free for every teacher"; Oomba itself is the Teacher plan's): its rail (Activities, Assigned, Plan, Groups, Seats, Today, Board tools; Activities is search only; Supports is at the foot of Today) and
  // its dock (Start class, Sign-in code, Hands, End class...); docs/decisions.md "Hub layout: rail, drawers and dock"
  hub: '/class/:class/hub',
  classStudents: '/class/:class?tab=students',
  classSettings: '/class/:class?tab=settings',
  classLessons: '/class/:class?tab=lessons&view=oomba',
  classAssigned: '/class/:class?view=assigned',
  dashboard: '/class/:class/dashboard',
  progress: '/class/:class/progress',
  gclassroom: '/class/:class/google-classroom',
  // /live takes the teacher to their class's Hub with the live layer open ("Which class?" with several, "Make a class"
  // with none): live games start in the Hub (docs/decisions.md "Live games start in the Hub")
  live: '/live',
  school: '/school/:school',
  schoolPeople: '/school/:school?tab=people',
  schoolSettings: '/school/:school?tab=settings',
  inviteTeacher: '/school/:school/invite',
  figures: '/figures',
  // Teaching tools (docs/decisions.md "Teaching tools holds Build and My library"): Create, My library, Find Oomba activities.
  tools: '/tools',
  myLibrary: '/tools?view=library',
  findOomba: '/tools?view=oomba',
  // Science and Math Lab (docs/plans/science-and-math-lab.md): each collection's page, with every activity's About
  science: '/learn/science',
  mathLab: '/learn/math-lab',
  library: '/read',
  makeSchool: '/signup/teacher/school',
  grammarLab: '/courses/grammar-lab',
  grammarTeach: '/teach/grammar-lab',
  grammarProgress: '/class/:class/grammar-lab',
  // the teacher's own Settings (the menu behind their picture): Oomba chat, language, appearance, password
  settings: '/me/settings',
  // My question sets for live activities (Teaching tools' Live activity questions card)
  liveSets: '/live/sets',
  // Reading fluency (routes/reading-fluency.js), only while READING_FLUENCY is on (when: 'fluency')
  readingFluency: '/teach/reading-fluency',
});

// Steps. In text: {link} is the step's page (its words in link), {b:<locale key>} a button or tab's label in bold,
// {site} the site's own address (oomba.ai).
// need: 'class' or 'school' (the task is about one of theirs); when: the feature is on for this teacher.
// own: a step only for a school that lets students use their own accounts (true) or only for one that does not (false).
// win: a step only for a teacher with the Hub's windows (HUB_WINDOWS, services/hub-windows.js hubWindowsFor: true) or
// only for one without them (false); docs/decisions.md "Hub windows: guidance, and on for every teacher (3 Dec 2026)".
const step = (text, page = null, link = '', { own, win } = {}) => ({ text, page, link, ...(own !== undefined ? { own } : {}), ...(win !== undefined ? { win } : {}) });
export const HELP = Object.freeze({
  'create-class': { title: 'Make a new class', need: 'school', action: 'createClass', steps: [
    step('Open {link}.', 'classes', 'your classes'),
    step('Tap {b:school.class.new}.'),
    step('Type a class name and, if you like, a grade.'),
    step('Tap {b:school.class.create}. The class opens on its {b:school.classTabs.students} tab.'),
  ] },
  'open-dashboard': { title: 'Open a class\'s Class screen', need: 'class', go: 'dashboard', steps: [
    step('Open {link}.', 'class', 'your class'),
    step('Tap {b:dash.entry.teacher}.'),
  ] },
  'add-students': { title: 'Add students and make their login cards', need: 'class', go: 'class', action: 'addStudents', steps: [
    step('Open {link}.', 'classStudents', 'your class\'s Students tab'),
    step('Type the students\' names, one on each line, under {b:school.class.newAccounts}.'),
    step('Tap {b:school.class.createCards}, then print the cards.'),
  ] },
  // The class code (chat audit 7b: "every student who uses the code sends a request" was wrong): where it is, where
  // students type it, and who joins straight away (services/schools.js requestJoin; the Students tab's own words).
  'class-code': { title: 'Students join with the class code', need: 'class', go: 'class', steps: [
    step('Open {link}: the code is under {b:school.class.joinCode}.', 'classStudents', 'your class\'s Students tab'),
    step('Each student signs in: on their {b:nav.home} they type the code under {b:classes.join} (or {b:classes.joinAnother} at the bottom) and tap {b:classes.joinButton}.'),
    step('Students with a school account from your school join the class straight away: there is nothing to approve.'),
    step('Students who use their own Oomba Academy account send a join request instead: you approve it on the class\'s Students tab and type their real name for your class list.', null, '', { own: true }),
    step('Students with their own Oomba Academy account cannot join with the code: your school uses school accounts only.', null, '', { own: false }),
  ] },
  'print-cards': { title: 'Print login cards again', need: 'class', go: 'class', steps: [
    step('Open {link}.', 'classStudents', 'your class\'s Students tab'),
    step('Tap {b:school.class.reprint} (each student gets a new password).'),
    step('Print the cards.'),
  ] },
  'invite-coteacher': { title: 'Add a co-teacher to a class', need: 'class', go: 'class', steps: [
    step('Open {link}.', 'classSettings', 'your class\'s Settings tab'),
    step('Under {b:school.class.teachers}, pick a teacher from your school and tap {b:school.class.addTeacher}.'),
    step('Not at your school yet? Open {link} and send them an invite first.', 'inviteTeacher', 'Invite a teacher'),
  ] },
  'assign-game': { title: 'Assign an activity', need: 'class', action: 'assign', steps: [
    step('Open {link}.', 'classLessons', 'your class\'s Activities tab'),
    step('Tap {b:folders.findOomba} and pick an activity.'),
    step('Tap {b:lessons.assign.button}. You can set {b:lessons.assign.due}.'),
    step('In the Oomba chat (part of the Teacher plan), an activity\'s card has {b:js.companion.card.assign}. For Atlas Quest, Arithmetic Lab, Algebra Builder, Time Master, Crossword and Mistake Hunt it stays grey, with the reason under it, until you have saved an activity of your own in it: tap {b:js.companion.card.play}, make one and save it, then ask again for a new card.'),
    step('Students open Arithmetic Lab, Algebra Builder and Time Master at their own screen (a class code, or practice on their own), never Who is playing or I am a teacher. To give them your own problems, assign one of your saved activities.'),
  ] },
  'due-dates': { title: 'Set or change a due date', need: 'class', action: 'changeDue', steps: [
    step('Open {link}.', 'classAssigned', 'the activities and lesson plans you assigned'),
    step('Open one and set {b:lessons.assign.due}, then tap {b:lessons.assign.button}.'),
  ] },
  // (in the chat itself: doAction hostLive's card asks these questions and opens the room in the Hub, already set up;
  // docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)")
  'host-live': { title: 'Start a live activity', when: 'live', action: 'hostLive', steps: [
    step('Ask Oomba (part of the Teacher plan) to host a live activity, or on an activity\'s card in the chat tap {b:js.companion-assign.hub.btn}, then {b:js.companion-assign.hub.game.live}. The chat asks the setup questions on its card: the activity, its questions, who can join, the most players, and teams and how they score. Tap {b:live.landing.open} and the room opens in your class\'s Hub, already set up: its host room opens there (the chat minimizes), and the Live pill at the top opens it again.', null, '', { win: false }),
    step('Ask Oomba (part of the Teacher plan) to host a live activity, or on an activity\'s card in the chat tap {b:js.companion-assign.hub.btn}, then {b:js.companion-assign.hub.game.live}. The chat asks the setup questions on its card: the activity, its questions, who can join, the most players, and teams and how they score. Tap {b:live.landing.open} and the room opens in your class\'s Hub, already set up: its host room opens there in a window beside the open chat (on a narrow screen the chat steps aside first), with {b:js.homeroom-livegame.share} and {b:js.homeroom-livegame.end} at its top.', null, '', { win: true }),
    step('The live room\'s window moves, resizes and goes full screen like any Hub window. {b:js.hub-windows.minimize} puts it in the dock\'s {b:js.hub-windows.windows} group; {b:js.hub-windows.close} closes the window but leaves the activity running, and the Live pill at the top opens it again.', null, '', { win: true }),
    step('Or open {link}. Live activities start in your class\'s Hub: it opens with the live activity ready to set up.', 'live', 'Start a live activity'),
    step('In the Hub, it is also {b:homeroom.catalog.hostAny} in the {b:js.homeroom.hub.rail.lessons} drawer, or {b:js.homeroom.hostLive} under More.'),
    step('There, pick the activity and its questions, then open the room. Your students join from their desk (no code), from the Join banner on their {b:nav.home}, or by typing a code under {b:kidHome.join.title} on {b:nav.home} or through Learn\'s {b:live.entry.join} door.'),
    step('Guests and anyone outside the class, like a guest presenter or another class, use the {b:js.homeroom-livegame.share} link, the QR code, or the code at /join.'),
    step('Results are on the class\'s Overview, under Progress, in Live activities history.'),
  ] },
  progress: { title: 'See progress and the gradebook', need: 'class', go: 'progress', steps: [
    step('Open {link}.', 'progress', 'your class\'s Progress tab'),
    step('Each student\'s progress, scores and answers are there; you can download them as a spreadsheet (CSV).'),
  ] },
  'share-worksheet': { title: 'Give students a Figures worksheet', steps: [
    step('Open {link} and open your worksheet.', 'figures', 'Figures'),
    step('Tap {b:js.figures-sheet.assign}, pick the class and, if you like, {b:js.figures-sheet.assignDue}.'),
    step('Tap {b:js.figures-sheet.assignGo}.'),
  ] },
  'school-settings': { title: 'Change your school\'s settings', need: 'school', admin: true, steps: [
    step('Open {link}.', 'schoolSettings', 'your school\'s Settings tab'),
    step('Change what you need and save. Only school admins can do this.'),
  ] },
  'google-classroom': { title: 'Connect Google Classroom', need: 'class', when: 'gc', steps: [
    step('Open {link}.', 'gclassroom', 'Google Classroom for your class'),
    step('Tap {b:gclassroom.connect.button} and sign in with your school Google account.'),
    step('Pick the Classroom class to link to this class.'),
  ] },
  // Grammar Lab (behind GRAMMAR_LAB): only for a teacher it lets in (grammar-lab-access.js mayAssignGrammarLab).
  'assign-grammar': { title: 'Assign Grammar Lab (K-12 grammar and writing)', when: 'grammar', steps: [
    step('Open {link}.', 'grammarTeach', 'Grammar Lab for your classes'),
    step('Pick the grade band, then a unit: tap {b:grammarLab.teach.assignUnit} for the whole unit, or {b:grammarLab.teach.assignTopic} for one topic ({b:grammarLab.teach.assignRoom} for a proofread room).'),
    step('Pick the class (or some students) and, if you like, a due day, then tap {b:grammarLab.teach.assign}.'),
    step('To try it as a student first, open {link}.', 'grammarLab', 'Grammar Lab'),
  ] },
  'grammar-progress': { title: 'See Grammar Lab progress', need: 'class', when: 'grammar', steps: [
    step('Open {link}.', 'grammarProgress', 'your class\'s Grammar Lab progress'),
    step('Each topic shows how many students mastered it or started it; open a student for their topics.'),
  ] },
  // The Hub (docs/decisions.md "Hub layout: rail, drawers and dock"): a class's tabs read Overview, Hub, Class screen; the
  // Hub's rail down the side opens one drawer at a time, its dock at the foot of the board runs class.
  'hub-class': { title: 'Start and end class in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.startClass} in the dock at the foot of the board: every desk is asked to come to the Hub.'),
    step('On a shared device, students open {site}/hr and type your class\'s sign-in code. Tap {b:js.homeroom.hub.signin} in the dock to show the code on screen.'),
    step('While class runs the dock has Hands, Pause screens, Bring to me, Look and Projector. When class is over, tap {b:js.homeroom.endClass} at the end of the dock.'),
  ] },
  // The Activities drawer (docs/decisions.md "Hub: the Lessons drawer is search only"): one search box, no filter chips
  // and no grade menu; it finds by name, subject, grade and kind, every word together.
  // A teacher's own files in the Hub (docs/decisions.md "Hub: open your own files (1 Dec 2026)", "Hub: PowerPoint slides open (4 Dec 2026)").
  'hub-files': { title: 'Put your own file (PDF, slides, Word, a picture) on the Hub\'s board', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Drag a file from your computer onto the board: it lands where you drop it. Or tap {b:js.homeroom.hub.rail.lessons} on the rail and then {b:homeroom.files.upload}: it goes in the middle of what you see. PDFs, PowerPoint slides (.pptx, .ppt, .odp), pictures and Word files (.docx) work, up to 10 MB.'),
    step('A PowerPoint deck takes a few seconds to become pages, then opens like a PDF, one slide a page. If it does not open, or for Keynote slides, save the deck as a PDF first (PowerPoint: File, Save as, PDF; Keynote: File, Export To, PDF) and drop the PDF.'),
    step('Drag the file\'s bar to move it (a picture moves by a drag anywhere on it, on a phone too; a PDF by its page with a mouse, or with a finger press and hold on it, then drag) and pull a corner to resize it. Zoom the board in and out as usual (pinch on a tablet): the page stays sharp. Use the arrows on its bar, or tap it and use the arrow keys (or swipe on a tablet), to turn the pages; a Word file scrolls inside it. It stays where you left it, on its page.'),
    step('On its bar: {b:js.homeroom-files.showScreen} puts the same page on the class screen and follows as you turn pages; {b:js.homeroom-files.focus} zooms the board to it; {b:js.homeroom-files.openBig} opens it over the whole board, with {b:js.homeroom-files.addLibrary} (then it is in My library in the {b:js.homeroom.hub.rail.lessons} drawer, in every class) and Remove; {b:js.homeroom-files.offBoard} takes it off the board (it stays in My library); so does tapping it and pressing Delete.', null, '', { win: false }),
    step('On its bar: {b:js.homeroom-files.showScreen} puts the same page on the class screen and follows as you turn pages; {b:js.homeroom-files.focus} zooms the board to it; {b:js.homeroom-files.popOut} opens it in a window on the board that you can move, resize, put side by side with another or make full screen, with Back and Next for its pages and {b:js.homeroom-files.addLibrary} (then it is in My library in the {b:js.homeroom.hub.rail.lessons} drawer, in every class); {b:js.homeroom-files.offBoard} takes it off the board (it stays in My library); so does tapping it and pressing Delete.', null, '', { win: true }),
    step('Only you see your file\'s pages: another teacher of the class sees its name only, students never get it, and the class sees it on the class screen only while you show it.'),
  ] },
  // The quiet games, on the teacher's own screen (docs/decisions.md "Hub: the quiet games on my screen (1 Dec 2026)").
  'hub-quiet': { title: 'Show a quiet game (a noise meter) on your screen in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.lessons} on the rail and type quiet (or the game\'s name: Remi\'s Quiet Meadow, Quiet Bounce or Popcorn Hush). They are under {b:homeroom.catalog.tools}, {b:homeroom.catalog.quiet}.'),
    step('Tap one ({b:homeroom.catalog.quietTag}): it opens over the board on your screen, never on students\' devices. Tap Full screen in it to fill the screen, or put the Hub on the projector.', null, '', { win: false }),
    step('Tap one ({b:homeroom.catalog.quietTag}): it opens in its own window on your screen, never on students\' devices. Tap {b:js.hub-windows.full} on its window to fill the screen, or put the Hub on the projector.', null, '', { win: true }),
    step('Tap the game\'s own Start to let it listen: the browser asks for the microphone once. It hears only how loud the room is, on this screen; nothing is recorded or sent.'),
    step('From an Oomba chat card for one of them: tap {b:js.companion-assign.hub.btn}, then {b:js.companion-assign.hub.game.screen}.'),
    step('Your aide (in the Hub) and a sub with your sub link (on their page) can open them too: {b:homeroom.catalog.quiet} at the top of their page, then a game.'),
  ] },
  // Science and Math Lab activities (docs/plans/science-and-math-lab.md section 4; the pilot playthrough, 5 Dec 2026):
  // where they are, using one with the class, and how their progress counts (labkit/core/lab.js report).
  'lab-activity': { title: 'Use a Science or Math Lab activity with your class', need: 'class', steps: [
    step(`Open {link} for ${labNames('science')}.`, 'science', 'Science'),
    step(`Open {link} for ${labNames('math-lab')}. Each activity on these pages has its About: its topics, learning goals and standards.`, 'mathLab', 'Math Lab'),
    step('Play it yourself first: it has screens to explore and challenges with stars. Reset (the round arrow at the top) puts a screen or challenge back to its start. In a challenge each student picks the help: Guided moves on by itself as soon as the goal is met, On my own waits for Check. Time me (off unless the student turns it on) shows the time and their best time; it never changes stars or progress.'),
    step('Hand it out in {link}: tap {b:js.homeroom.hub.rail.lessons} on the rail, type its name, tap it, then a desk, a group or {b:js.homeroom.ho.wholeClass}. From its card in this chat, tap {b:js.companion-assign.hub.btn}, then {b:js.companion-assign.hub.game.hand}.', 'hub', 'your class\'s Hub'),
    step('Its progress counts challenges passed out of all of them (3 stars on one challenge is still one). A student is done when every challenge is passed, or after 2 minutes of play. See it on {link}.', 'progress', 'your class\'s Progress'),
  ] },
  'hub-handout': { title: 'Find and hand out an activity in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.lessons} on the rail. It has just one search box: type a name, a subject (math), a grade (grade 3, 3rd or g3), or live, tools, my, board or lesson plan. Every word must match, like math grade 3. My library there has what you made: your activities, sets, lesson plans and quiz sets, and your saved boards and worksheets. Something just made in Oomba shows first with a {b:js.homeroom-use.new} tag. A saved board or a worksheet works like a teaching tool: tap it for {b:js.homeroom.tool.start} (a board) or {b:js.homeroom.tool.figShow} (a worksheet), {b:js.homeroom.tool.handOut} or {b:js.homeroom.tool.fullPage}.'),
    step('Tap an activity, then a desk, a group or {b:js.homeroom.ho.wholeClass}, or drag it there. {b:homeroom.multi.select} picks several at once. Every Oomba activity is there, Arithmetic Lab and Algebra Builder too (type their name or math). A student opens Arithmetic Lab, Algebra Builder or Time Master at their own screen, never Who is playing or I am a teacher.'),
    step('From an activity\'s card in this chat: tap {b:js.companion-assign.hub.btn}, then {b:js.companion-assign.hub.game.hand}: the Hub opens with it picked, ready for a desk, a group or {b:js.homeroom.ho.wholeClass}.'),
    step('To try an activity yourself first, tap it, then {b:js.homeroom.area.title}: it waits there as a Ready card (students never see it). Tap the card: it opens in a window as a preview where nothing is saved, with {b:js.hub-windows.asStudent} to see the student\'s path. Its {b:js.homeroom.area.handOut} (on the card\'s ⋯) hands it out.', null, '', { win: true }),
    step('Everything you hand out gets a card in {b:js.homeroom.area.title}, the yellow area on your Hub\'s board. Tap an activity\'s card to try it in a window, a preview where nothing is saved.', null, '', { win: true }),
  ] },
  // Teaching tools on the board (docs/decisions.md "Hub: Start with my class"): a Manipulatives tool started with the whole
  // class makes the board its live room (every desk gets it); its controls are in the dock; Figures shows a worksheet.
  'hub-tool-start': { title: 'Use a teaching tool with the whole class in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.lessons} on the rail, find a Manipulatives tool (type tools or its name) and tap it. Tap {b:js.homeroom.tool.start}: your board becomes the tool\'s room and every desk gets it, each student in their own square. To give it to a group or one desk instead, tap that group or desk.'),
    step('The dock at the foot of the board runs the room: the tool\'s name ({b:js.homeroom-classroom.switchTool} and {b:js.homeroom-classroom.fullPage}), {b:js.homeroom-classroom.hands}, {b:js.homeroom-classroom.bring}, the steps when the board has them, and {b:js.homeroom.hub.more} for the room\'s settings. The projector shows your teacher\'s area.'),
    step('To change tools while the room runs, tap the tool\'s name in the dock, then {b:js.homeroom-classroom.switchTool}, and tap another tool or one of your saved boards: its bar shows over the room. Tap {b:js.homeroom.tool.start} and say yes: the Hub ends the running tool and starts the new one, or loads your board into your area.'),
    step('When you are done, tap {b:js.homeroom-classroom.endBack} and say yes: the tool leaves every desk, everyone\'s work is saved, and the desks come back.'),
    step('A saved board of yours (My library in the same drawer) starts the same way: {b:js.homeroom.tool.start} opens its tool\'s room with your board in your area, its steps too. If that tool\'s room is already running, the Hub asks before it replaces what is in your area.'),
    step('For Figures, tap it and then {b:js.homeroom.tool.figShow}, pick a worksheet, and go through it with Next. {b:js.homeroom-figscreen.showAnswer} shows the answer on the projector too; {b:js.homeroom-figscreen.handOut} gives it to every desk to answer.'),
    step('A Manipulatives tool kept in {b:js.homeroom.area.title} (its Ready card) opens just for you in a window when you tap the card; {b:js.homeroom.tool.start} still makes the whole board the tool\'s room.', null, '', { win: true }),
  ] },
  'hub-seats': { title: 'Arrange seats in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.seats} on the rail down the side.'),
    step('Pick {b:js.homeroom.seats.rows} or another layout, then drag any desk. Tap {b:js.homeroom.seats.done}.'),
  ] },
  'hub-groups': { title: 'Make groups in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.groups} on the rail: name each group, pick its color and who is in it.'),
    step('Tap {b:js.homeroom.save}.'),
  ] },
  // Board tools (docs/decisions.md "Hub: Board tools on the rail, Supports in Today"): the teacher's own pen, notes,
  // text and shapes on the board, a drawer of the rail; narrow, picking a tool shuts it so the board shows.
  'hub-board-tools': { title: 'Draw, write and add shapes on the Hub\'s board', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.tools} on the rail: {b:js.homeroom.select}, {b:js.manip-room.note}, {b:js.manip-room.text}, {b:js.manip-room.pen} (with its colors), {b:js.homeroom.erase.tool} and shapes, with undo and redo.'),
    step('Pick one and use it anywhere on the board. On a phone or a small tablet the drawer shuts when you pick, and the pen\'s colors, undo and redo sit in one slim bar on the board (across its top on a phone). Tap {b:js.homeroom.select} there to stop.'),
  ] },
  'hub-plan': { title: 'Plan the day in the Hub', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.plan} on the rail, then ask Oomba for today\'s plan (Oomba is part of the Teacher plan).'),
    step('In the Plan drawer tap {b:js.homeroom-plan.start}. While it runs the top bar shows Now, the minutes left and Next; {b:js.homeroom-plan.finish} is in the Plan drawer.'),
  ] },
  'hub-today': { title: 'See today at a glance and supports', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.today} on the rail for today\'s handouts, Needs a look and attendance.'),
    step('At the foot of the Today drawer tap {b:js.homeroom.hub.rail.supports} for each student\'s supports; tap a student to change theirs. Or tap a student\'s name on their desk.'),
  ] },
  // The Assigned drawer (docs/decisions.md "Hub: the Assigned drawer"): what students have from the class now, with no
  // students or nobody signed in too; Take back and Remove from class ask first.
  'hub-assigned': { title: 'See or take back what\'s assigned', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.rail.assigned} on the rail: everything students have from this class now, by Whole class, each group and each student, with due dates and how many are done.', null, '', { win: false }),
    step('Tap {b:js.homeroom.assigned.takeBack} on a handout and say yes: it leaves their desks. Their work is kept, and it comes back if you hand it out again. Lessons assigned in Overview have {b:js.homeroom.assigned.remove} instead.', null, '', { win: false }),
    step('{b:js.homeroom.area.title}, the yellow area on your Hub\'s board, has a card for everything students have from this class now: who has it (Whole class, a group in its color, or students), when it is due, how many are done, started and not started, how many need help and how many are working on it right now. Cards working now and needing help come first, then by due date, then the newest. Your Ready cards (kept for later, not handed out) come last.', null, '', { win: true }),
    step('Tap an activity\'s card to try it in a window, a preview where nothing is saved. A lesson plan, worksheet or Manipulatives practice set opens in a window as your teacher\'s view of it; a Manipulatives tool opens there for you to try. A book\'s card opens its ⋯ instead. {b:js.homeroom.hub.rail.assigned} on the rail zooms the board to the cards; when there are more than fit, the area scrolls, and you can pull its edges to make it bigger.', null, '', { win: true }),
    step('Tap ⋯ on a card, then {b:js.homeroom.area.takeBack}, and say yes: it leaves their desks. Their work is kept, and it comes back if you hand it out again. Lessons assigned in Overview have {b:js.homeroom.area.remove} instead; a Ready card has {b:js.homeroom.area.handOut} and {b:js.homeroom.area.takeOff}.', null, '', { win: true }),
  ] },
  // The dock's More (public/js/homeroom.js): the class's helpers and the Hub's own settings. Aides: Plan, Today and
  // Supports read only, never Start or End class (docs/decisions.md "Hub layout: rail, drawers and dock").
  'hub-helpers': { title: 'Add an aide, make a sub link, and the Hub\'s other settings', need: 'class', when: 'hub', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('Tap {b:js.homeroom.hub.more} in the dock at the foot of the board.'),
    step('{b:js.homeroom.helpers.aides}: add an aide. An aide sees the Plan, Today and Supports drawers, read only, and cannot start or end class. They can open the quiet games (noise meters) on their screen from {b:homeroom.catalog.quiet}.'),
    step('{b:js.homeroom.helpers.subMenu}: a link for a substitute that works for one school day, with your note for them. Their page has {b:homeroom.catalog.quiet} too.'),
    step('Also there: {b:js.homeroom.k2.menu} (simpler desks for young students), {b:js.homeroom.parents.menu}, {b:js.homeroom.draw.menu} and {b:js.homeroom.tourMenu}.'),
  ] },
  // The Hub's windows (HUB_WINDOWS: services/hub-windows.js hubWindowsFor; public/js/hub-windows.js; docs/decisions.md
  // "Hub: windows (3 Dec 2026)", "Hub: games, quiet games and live in windows (3 Dec 2026)"): only for a teacher with them
  // (when: 'hubwin'); off, this task is not offered at all (tasksFor).
  'hub-windows': { title: 'Use windows in the Hub: open, move, resize, side by side, full screen', need: 'class', when: 'hubwin', steps: [
    step('Open {link}.', 'hub', 'your class\'s Hub'),
    step('These open in a window on the board, so the board stays usable around them: a board file\'s {b:js.homeroom-files.popOut}, a card in {b:js.homeroom.area.title} (an activity, a lesson plan, a worksheet, a Manipulatives tool or set, or a Ready card: a tap on it), a quiet game, and a live activity. A window sits over the board, the cards too: move it, minimize it or close it to get back to them. Tap the same one again to bring its window to the front.'),
    step('Drag a window by its title bar to move it, and pull an edge or a corner to resize it. Drag it to the left or right side to fill that half, so two sit side by side; drag it to the top, or double-click its title bar, to maximize it (double-click again to restore). It never covers the open Oomba chat.'),
    step('On its title bar: {b:js.hub-windows.minimize} puts it in the {b:js.hub-windows.windows} group at the start of the dock (tap its chip to bring it back); {b:js.hub-windows.maximize} and {b:js.hub-windows.restore}; {b:js.hub-windows.close} closes it.'),
    step('{b:js.hub-windows.full} fills the whole screen with that window alone: the Hub and the chat are hidden until you tap {b:js.hub-windows.exitFull} or use the Esc key, then everything is back as it was.'),
    step('An activity from a card in {b:js.homeroom.area.title} opens as a preview: its window says {b:js.hub-windows.badgePreview}, and nothing you do in it is saved. Tap {b:js.hub-windows.asStudent} to see the student\'s path (no Who\'s playing? and no teacher screen); it still saves nothing, and the window says {b:js.hub-windows.badgeStudent}.'),
    step('With a keyboard: the window menu (the icon at the start of the title bar) has {b:js.hub-windows.move} and {b:js.hub-windows.resize}: use the arrow keys, Enter to finish, Esc to put it back. Alt+F6 goes to the next window.'),
    step('Up to 6 windows can be open: close one to open another. Up to 3 activities, quiet games and live rooms run at once; another one pauses one (a minimized one first), which then says "Paused to save memory. Tap to resume." and loads again when you tap it. A file\'s window never pauses.'),
    step('On a phone each window fills the screen, one at a time: switch with the chips in the dock. Windows are only on your screen; students never get them on their devices.'),
  ] },
  // Teaching tools: where a teacher makes something new, and where it is afterwards (teachers have no Build page).
  'make-something': { title: 'Make an activity, worksheet or other material', steps: [
    step('Open {link}.', 'tools', 'Teaching tools'),
    step('On {b:toolsHome.tabs.make}, tap {b:toolsHome.build.title} to describe it, paste a lesson plan or upload a PDF for the Builder, or tap a tool\'s button, like {b:toolsHome.cards.figures.go} or {b:toolsHome.cards.crossword.go}.'),
    step('What you make is saved in {b:myLibrary.title}, ready to hand out in the Hub or assign.'),
  ] },
  'find-my-things': { title: 'Find something you made', steps: [
    step('Open {link}.', 'myLibrary', 'My library'),
    step('Search, or tap a type like {b:myLibrary.types.worksheets} or {b:myLibrary.types.plans}. Collections are on the left.'),
    step('Open it, or tap {b:folders.assign} to give it to a class.'),
  ] },
  'find-oomba-lessons': { title: 'Find a ready-made Oomba activity', steps: [
    step('Open {link}.', 'findOomba', 'Find Oomba activities'),
    step('Search, or pick a grade and a subject, then open one to try it or assign it.'),
  ] },
  // What students and kids see (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"). The student pages are not
  // a teacher's to open, so these steps link only the teacher's own pages and name the students' buttons.
  'student-home': { title: 'What students see on their Home', steps: [
    step('Students have three tabs: {b:nav.home}, {b:nav.study} and {b:nav.me}. Signing in takes them to {b:nav.home}.'),
    step('{b:kidHome.todo.title}: everything open and assigned to them in all their classes, soonest due first, with {b:kidHome.todo.start}. It says {b:kidHome.todo.allDone} when nothing is left. Work that opens later, or that you gave to other students, is not there.'),
    step('{b:kidHome.desk.title}: only in a class with the Hub. It is dark with {b:kidHome.desk.open} once you tap Start class in the class\'s Hub; until then it is greyed out with "Your class isn\'t on right now".'),
    step('{b:kidHome.join.title}: your students join a live activity from their desk (no code), from the Join banner on their {b:nav.home} ({b:classes.live.join}), or by typing a code under {b:kidHome.join.title} on {b:nav.home} or through Learn\'s {b:live.entry.join} door. Guests have no student {b:nav.home}: guests and anyone outside the class use the {b:js.homeroom-livegame.share} link, the QR code, or the code at /join. There is no Join in a student\'s top bar.'),
    step('{b:dash.w.score.mine}: their own points from the Class screen (the ones given to them) for {b:kidHome.points.p.week}, {b:kidHome.points.p.month}, {b:kidHome.points.p.year} or {b:kidHome.points.p.all}, one line for what the whole class earned together, and the class goal, which counts the whole-class points earned since it was set (so it can be lower than the scoreboard\'s Whole-class points total).'),
    step('{b:kidHome.progress.title} shows how many open activities they finished and their average score, from the class\'s progress page; {b:kidHome.history.title} lists finished work with its score.'),
    step('{b:kidHome.links.play} and {b:kidHome.links.read} at the bottom open the activities and the Story Library.'),
  ] },
  'student-study': { title: 'Which tools students see in Study tools', steps: [
    step('{b:nav.study} has {b:study.build.title} (the Builder) and {b:study.tabs.mine}, what they built.'),
    step('Then the tools students can already use: Flashcards, Crossword, Mistake Hunt, Algebra Builder and Typing Zoo while each is turned on, {b:study.cards.notebook.name} in a class with the Hub, Manipulatives only when one of their teachers has Manipulatives, and {b:study.cards.story.name} only while the Story Builder is on.'),
    step('Making a crossword, a Mistake Hunt set or a worksheet stays in {link}. Students try a sample, or open yours from an assignment or its class code.', 'tools', 'Teaching tools'),
  ] },
  'student-me': { title: 'Students\' Me page and the class sign-in', steps: [
    step('{b:nav.me}: their picture and name, {b:kidMe.character}, {b:me.tiles.friends}, {b:me.tiles.favorites}, {b:kidMe.myClass} and {b:me.tiles.settings} (chat, language, appearance, password), and {b:me.signOut.button}.'),
    step('On the class sign-in page, a student who is already signed in goes straight to their desk, or picks the class when they have several. A shared device that nobody is signed in on still uses the class code; {b:homeroom.signin.mine.other} switches.'),
    step('Someone playing without an account is a guest on that device: their top bar shows {b:layout.signIn}, never a name.'),
  ] },
  // The student's desk in a class with the Hub (routes/homeroom.js the desk, public/js/homeroom-desk.js, notebook.js).
  'student-desk': { title: 'What students see on their desk (classes with the Hub)', steps: [
    step('Students open their desk with {b:kidHome.desk.open} on their {b:nav.home} once you tap Start class in the Hub, or from the class sign-in page. It shows what you handed out, with due days, in order or in any order.'),
    step('The desk\'s dock: {b:homeroom.desk.myDesk}, {b:homeroom.desk.teacherArea}, {b:homeroom.desk.library}, {b:homeroom.desk.room} and {b:homeroom.desk.notebook}. There is a pad for doodles and working out.'),
    step('While class is live they have {b:js.homeroom-desk.hand.raise} (a question, help or the hall pass), which you see under Hands in the dock. Bring to me shows every desk your area; Pause screens shows {b:js.homeroom-desk.eyes}.'),
    step('{b:study.cards.notebook.name}: the notebook button at the bottom right of their pages (on the desk, the dock\'s last button); they can make it small. To read a student\'s notebook, in your class\'s Hub tap the student\'s name on their desk (or tap them in {b:js.homeroom.hub.rail.supports}, at the foot of the {b:js.homeroom.hub.rail.today} drawer), then {b:js.homeroom-helpers.notebook}.'),
    step('Supports you set (extra time, read aloud, simpler wording, bigger text) show on that student\'s desk as tools, never as a label.'),
    step('Arithmetic Lab, Algebra Builder and Time Master open straight at the student\'s screen from a handout or an assignment: a signed-in student never sees Who\'s playing? or I\'m a teacher.'),
  ] },
  // Troubleshooting what a student sees (kid-home.js todoAcross: open work assigned to them; the desk; the class code).
  'student-missing': { title: 'When a student can\'t find their work or their class', steps: [
    step('Not in their {b:kidHome.todo.title}? It lists only work that is open now and assigned to them. Work that opens later, or that you gave to other students or a group they are not in, is not there. Check the class\'s {b:school.classTabs.games} tab in Overview.'),
    step('Handed out in the Hub? It is on their desk and in To do. One handed out in order opens only once the one before it is done. The Hub\'s {b:js.homeroom.hub.rail.assigned} drawer shows who has it.'),
    step('Desk greyed out? It opens once you tap Start class in the class\'s Hub.'),
    step('Not in your class yet? They type the class code on their {b:nav.home} under {b:classes.join}. The code and any join requests are on the class\'s {b:school.classTabs.students} tab in Overview.'),
    step('Forgot their password? On the {b:school.classTabs.students} tab tap {b:school.people.reset} beside them (a new login card), or {b:school.class.reprint} for everyone.'),
    step('A tool missing from {b:nav.study}? Each tool shows only while it is turned on, and Manipulatives only when one of their teachers has it.'),
  ] },
  // The class goal on the Class screen's points (services/dash.js goalAction; the chat: doAction setClassGoal).
  'class-goal': { title: 'Set a class goal for points', need: 'class', go: 'dashboard', steps: [
    step('Open {link}.', 'dashboard', 'your class\'s Class screen'),
    step('On the points (each student) widget, tap {b:dash.w.score.goalSet}.'),
    step('Type the reward and how many whole-class points the class needs, then tap {b:dash.w.score.goalSave}. Later: {b:dash.w.score.goalReached} or {b:dash.w.score.goalClear}.'),
    step('Students see it in {b:dash.w.score.mine} on their {b:nav.home}, and the projector shows it.'),
  ] },
  // The Class screen (routes/dash.js): no date or clock in its header (#803); clock widgets stay.
  'class-screen': { title: 'Use the Class screen on the projector', need: 'class', go: 'dashboard', steps: [
    step('Open {link}.', 'dashboard', 'your class\'s Class screen'),
    step('Tap {b:dash.top.projector} to show it full screen. Tap {b:dash.top.edit} to add widgets (a timer, a clock, the scoreboard, a checklist and more), move them or pick a background, then tap {b:dash.top.done}.'),
    step('{b:js.dash.eyes} pauses every student\'s screen for a moment. {b:js.dash.push.title} sends an activity, a live activity, a lesson or an approved link to their screens.'),
    step('Its header has no date or clock: add a clock or timer widget to show the time.'),
  ] },
  // A teacher's own Oomba chat settings (views/companion-settings.js oombaChatPanel) and the school's (companionSettings).
  'oomba-settings': { title: 'Hide students\' names in Oomba\'s answers, and other Oomba settings', steps: [
    step('Open {link} (the menu behind your picture, then {b:me.tiles.settings}).', 'settings', 'your Settings'),
    step('Under {b:companion.prefs.heading}, set {b:companion.prefs.hideNames} and tap {b:companion.prefs.save}. On (the default): a student\'s full name or username in an answer shows as "a student". Off: answers show exactly what Oomba wrote.'),
    step('Either way, your own messages always have your students\' names taken out before Oomba gets them.'),
    step('A school admin turns Oomba and its web search on or off for the whole school, and sets how long chats are kept, on {link} under {b:companion.settings.title}.', 'schoolSettings', 'your school\'s Settings tab'),
  ] },
  // Live activity questions (routes/tools-home.js liveQuestions card; routes/live.js /live/sets).
  'live-questions': { title: 'Make your own questions for a live activity', when: 'live', steps: [
    step('Open {link}. It is also the {b:toolsHome.cards.liveQuestions.name} card on Teaching tools\' {b:toolsHome.tabs.make}.', 'liveSets', 'My question sets'),
    step('Tap {b:live.sets.new}, or {b:live.sets.fromLesson} to have Oomba draft questions from your notes (on the card: {b:live.make.title}).'),
    step('When you start a live activity, in the Oomba chat\'s card or in your class\'s Hub, pick your set under its questions.'),
  ] },
  // Reading fluency (routes/reading-fluency.js; docs/decisions.md "Reading fluency (2 Dec 2026)"): only while
  // READING_FLUENCY is on and for staff it lets in (when: 'fluency'); off, these tasks are not offered at all (tasksFor).
  'reading-fluency-run': { title: 'Run a reading fluency check (a student reads a passage aloud)', when: 'fluency', steps: [
    step('Open {link}. It is also the {b:toolsHome.cards.readingFluency.name} card on Teaching tools\' {b:toolsHome.tabs.make}.', 'readingFluency', 'Reading fluency'),
    step('Pick the class, the student and a passage. Built-in starter passages (K to grade 8, each marked {b:js.reading-fluency.starter.badge}) are there for everyone; the page picks one at the student\'s level to start. Or tap {b:js.reading-fluency.passage.add} and type or paste your own, or drop a PDF or a .txt file (only its text is kept; a scanned PDF has no text to read, so type it). If you use a paper copy, check the word count against it.'),
    step('Tap {b:js.reading-fluency.setup.handOver} and give the device to the student. They see only {b:js.reading-fluency.student.start}, then the passage in large text to read aloud while it records, and {b:js.reading-fluency.student.done}: no menus and no chat. A printed copy works too if you prefer paper.'),
    step('Take the device back and tap {b:js.reading-fluency.student.teacherContinue}. Check the marks: tap a word once for an error, again for a self-correction, again to clear it; {b:js.reading-fluency.review.setEnd} if they stopped early. Then tap {b:js.reading-fluency.review.save}.'),
  ] },
  'reading-fluency-passages': { title: 'Reading fluency: starter passages, passages by level and Try next', when: 'fluency', steps: [
    step('On {link}, the passage list is grouped by level on your scale, with passages not levelled yet last. Pick a student: the level their readings so far point to is marked {b:js.reading-fluency.group.suggested} (no readings yet: the level where the class\'s grade starts), and those passages are a tap away.', 'readingFluency', 'Reading fluency'),
    step('Starter passages are short openings of openly licensed stories from the Story Library, levelled from their text (Flesch-Kincaid, with a Spache-style score for the early grades). Names, places and everyday words a US student may not know (foods, money, measures) are swapped for familiar ones, and stories built around them are left out (the credit says names and words changed), so the check measures reading, not decoding something unfamiliar. Every level is an estimate. Each has its credit (title, author, publisher, licence and source links) behind the info button next to its title.'),
    step('Starters are read-only and the same for every teacher. To change one, tap {b:js.reading-fluency.starter.copy}: the copy is yours to edit, and keeps the credit.'),
    step('Or ask Oomba, this chat, to write a new passage: say the level on your scale (or a grade), and a topic and fiction or nonfiction if you like, never a student\'s name. It measures the level from the text (an estimate) and saves the passage to your own passages, which only you see. Its card has {b:js.companion.made.open.passage} and {b:js.companion.made.passageEdit}; edit or remove it like any of your passages.'),
    step('After a reading, the results say what to try next: after an easy reading (95% or more, WCPM at or near the grade norm), a harder passage, up 1, 2, then 4 levels for easy readings in a row, or straight to where the class\'s grade starts when the passage was far below it and WCPM is at the norm; once a level was too hard, the level halfway between; below 90%, an easier one; 90 to 94%, stay at this level. It comes from the numbers alone, so it works when Oomba is resting.'),
    step('Tap the suggested passage\'s button to start the next reading at once: a starter or one of yours at that level the student has not read. If there is none, it says so: add one, or copy a starter and change it.'),
  ] },
  'reading-fluency-numbers': { title: 'What the reading fluency numbers and levels mean', when: 'fluency', steps: [
    step('WCPM is words correct per minute: words read minus errors, per minute of reading. Accuracy is the share of the words read that were correct. Words after where the student stopped do not count. Self-corrections count as correct.'),
    step('Accuracy bands: 95% or more is independent, 90 to 94% instructional, below 90% frustration. WCPM is compared with the Hasbrouck and Tindal grade norms (the 50th percentile for the class\'s grade and the season).'),
    step('Every level is an estimate: your own passage\'s level is estimated by AI from its text and kept on the passage (a starter\'s is worked out from its text and built in). An easy reading (95% or more, at or near the grade norm) says the student reads at least that level, not where they top out; 90 to 94% (or accurate but slow) is about that level; below 90% is below it. The student\'s level comes from all their readings, newer ones winning: shown as a level, "At least M (not tested above yet)" or "Between M and P". Use it alongside your own judgment.'),
    step('Pick the scale at the top of {link} (Guided Reading F&P, Lexile, ATOS or DRA). It is kept for you, and switching re-expresses every level without reading again.', 'readingFluency', 'Reading fluency'),
    step('Each student\'s WCPM and accuracy over time are charted on the tool and on the student\'s page (the class\'s {b:school.classTabs.progress} tab, then the student).'),
  ] },
  'reading-fluency-privacy': { title: 'Reading fluency: privacy, the microphone and the speech model', when: 'fluency', steps: [
    step('No sound is ever kept or sent: the reading is turned into words on the device, then the recording is dropped. The AI gets only the passage\'s text and those words with their times, never a name. The words heard are not saved; the marks and numbers are.'),
    step('The microphone works only on {link}, only after the student taps {b:js.reading-fluency.student.start}. If the browser blocked it, allow the microphone for this site in the browser\'s site settings (the icon next to the address) and try again.', 'readingFluency', 'Reading fluency'),
    step('The first time, the speech model (about 55 MB) downloads from Oomba Academy itself; the page shows its progress, and later readings start at once. On a slow device a reading can take a minute or two to process.'),
    step('If AI is unavailable (Oomba is resting), the rate, WCPM, accuracy and level still show from the app\'s own matching; only the AI marking is missing, and the level of a passage of your own not levelled yet (starters always have theirs). Tap words to fix the marks.'),
  ] },
  // A student shows their screen to the class (docs/decisions.md "Hub: a student shows their screen to the class (3 Dec
  // 2026)"; services/homeroom-share.js): only while CLASS_SHARE is on (when: 'share'); off, the task is not offered.
  'hub-share': { title: 'Show a student\'s screen to the class from the Hub', need: 'class', when: 'share', steps: [
    step('Open {link} and start class ({b:js.homeroom.hub.startClass} in the dock).', 'hub', 'your class\'s Hub'),
    step('Tap the student\'s desk to open their screen large, then {b:js.homeroom-live.share.ask}. Nothing shows until they say yes: their desk asks them, and even a student in the room taps {b:js.homeroom-desk.share.yes} themselves. If they tap {b:js.homeroom-desk.share.no}, you see that, and you can ask again.'),
    step('With their yes, the class screen (Projector in the dock) shows their activity live with their first name, the activity and the class. At their desk, on their doodle pad or reading, it shows that instead: their desk\'s cards, their drawing or the page they are on, never their notebook. One student at a time: a new yes replaces the one shown. Their desk shows a red bar, Your class can see your screen, with {b:js.homeroom-desk.share.stop}.'),
    step('To end it, tap {b:js.homeroom-live.share.stop} (in their large view, or on the bar over the board). It also ends when they stop, at End class, Pause screens, or when they are marked Absent or At home. Your aide can ask and stop too; a sub\'s link cannot. Students marked Absent or At home are never asked.'),
    step('Nothing is recorded: what shows is kept in memory only while they show.'),
  ] },
  // Diagrams the chat draws, and the slides brand (docs/decisions.md "Chat: makeDiagram (4 Dec 2026)", "Deck themes
  // and brands (4 Dec 2026)").
  'diagrams': { title: 'Make a maths diagram (a number line, a bar model, fraction bars...)', steps: [
    step('Ask Oomba, this chat, for the picture with its numbers: "a number line from 0 to 20 with hops of 2 from 8", "a bar model for 3/4 of 24", "fraction bars for 1/2, 2/4 and 4/8", "a tally chart of cats 7 and dogs 12".'),
    step('Oomba draws it from those numbers: number lines, bar models and tape diagrams, fraction bars, place-value cards, arrays, shapes, bar charts, tables, tally charts, coordinate planes, box plots, angles, right triangles and function machines. It does not make photos or free illustrations.'),
    step('The card under the answer shows the diagram. Tap {b:js.companion.made.diagramPng} for a picture, {b:js.companion.made.diagramSvg} for a drawing that stays sharp at any size, or {b:js.companion.made.diagramPptx} for a slide.'),
    step('It is drawn in your slides brand: set yours on {link}.', 'settings', 'your Settings'),
  ] },
  // Slides (docs/decisions.md "Teacher decks (4 Dec 2026)", "Chat: makeDeck (4 Dec 2026)"): free for every teacher;
  // Oomba drafting them is the Teacher plan's, and the step says so.
  'make-slides': { title: 'Make slides (a slide deck or a PowerPoint) for a lesson', steps: [
    step('Open {link}. On {b:toolsHome.tabs.make}, find the Slides card and tap {b:toolsHome.cards.slides.go}.', 'tools', 'Teaching tools'),
    step('Each slide has a layout (a title, a big idea, two columns, a diagram, a worked example, your turn, key words, a summary, an exit check): tap {b:decks.addSlide}, pick one and type in its places. A diagram slide draws fraction bars, a number line, a bar model and more from your numbers. Your slides save as you type.'),
    step('Tap {b:decks.present} to show them one at a time (arrow keys, full screen), or {b:decks.downloadPptx} for a PowerPoint file you can change.'),
    step('Your slides are in {link} under {b:myLibrary.types.decks}. In a class\'s Hub, search the Activities drawer for "slides" to show them on the board.', 'myLibrary', 'My library'),
    step('With the Teacher plan, Oomba (the chat) can make the slides for you: ask, for example, "slides on multiplying fractions for grade 5, step by step". The card under the answer has {b:js.companion.made.open.deck}, {b:js.companion.made.deckEdit}, {b:js.companion.made.deckPptx} and {b:js.companion-assign.hub.btn}.'),
    step('They are drawn in your slides brand: set yours on {link}.', 'settings', 'your Settings'),
  ] },
  'slides-brand': { title: 'Choose the look of your slides (your brand or your school\'s)', steps: [
    step('Open {link} and find {b:brands.heading}. It says whether your slides use your own brand, your school\'s or the Oomba look.', 'settings', 'your Settings'),
    step('Tap {b:brands.make} to pick a look to start from (Oomba, Futuristic, Chalkboard, Playful or Minimal), up to three colours, a font and your logo, then {b:brands.save}. Or tap {b:brands.startFromSchool} to copy your school\'s brand and change it.'),
    step('{b:brands.useSchool} removes your own brand: your slides go back to your school\'s.'),
    step('A school admin sets the school\'s brand on {link}.', 'schoolSettings', 'the school\'s Settings tab'),
    step('On a course step, {b:courses.lesson.downloadPptx} gives you its slides as a PowerPoint file you can change, in the brand that applies.'),
  ] },
  'find-books': { title: 'Find a book for the class', steps: [
    step('Open {link}.', 'library', 'the Story Library'),
    step('Pick a grade, then open a book: {b:js.companion.card.read} or {b:js.companion.card.assign}.'),
  ] },
});
export const TASKS = Object.freeze(Object.keys(HELP));
/** The tasks the chat may offer this teacher: a task behind a flag that is off (reading fluency, the Hub's windows, a
 *  student's screen on the class screen) is not named at all. */
export const tasksFor = async u => await filterAsync(
  TASKS,
  async k => (HELP[k].when !== 'fluency' || (u && (await fluencyFor(u)))) && (HELP[k].when !== 'hubwin' || (u && hubWindowsFor(u))) && (HELP[k].when !== 'share' || (await shareOn(u)))
);
/** A student's screen on the class screen (CLASS_SHARE, the Hub's): named only while it is on. */
const shareOn = async u => !!config.classShare && (await hubOn(u));

// A class step once the class is open (no link to it): its tab or button.
const PICKED_TAB = Object.freeze({ classStudents: 'school.classTabs.students', classSettings: 'school.classTabs.settings', classLessons: 'school.classTabs.games', classAssigned: 'school.classTabs.games', dashboard: 'dash.entry.teacher', progress: 'school.classTabs.progress', grammarProgress: 'school.classTabs.progress' });
const EXTRA_LABELS = ['school.class.new'];

/** The teacher's schools (staff only) and classes (as their teacher). */
const schoolsOfU = async u => (await S.schoolsOf(u.id)).filter(s => s.role && s.role !== 'student');
const classesOfU = async u => (await S.classesOf(u.id, 'teacher')).filter(c => !c.archived_at);
const on = async (when, u) => (when === 'live' ? liveOn() && (await canHost(u)) : when === 'gc' ? gcOn() : when === 'grammar' ? mayAssignGrammarLab(u) : when === 'hub' ? await hubOn(u) : when === 'fluency' ? await fluencyFor(u) : when === 'hubwin' ? (await hubOn(u)) && hubWindowsFor(u) : when === 'share' ? await shareOn(u) : true);

/** The class and school a how-to is about: the page's own, else the teacher's only one. */
export async function placeOf(u, page = {}) {
  const classes = await classesOfU(u), schools = await schoolsOfU(u);
  const cls = (page.classId && classes.find(c => c.id === page.classId)) || (classes.length === 1 ? classes[0] : null);
  const school = (cls && schools.find(s => s.id === cls.school_id)) || (schools.length === 1 ? schools[0] : null) || schools[0] || null;
  return { cls, school, classes, schools };
}
export const pathOf = (key, { cls, school } = {}) => {
  const p = PAGES[key];
  if (!p) return null;
  if (p.includes(':class') && !cls) return null;
  if (p.includes(':school') && !school) return null;
  return p.replace(':class', encodeURIComponent(cls ? cls.id : '')).replace(':school', encodeURIComponent(school ? school.slug : ''));
};

/** One task's steps for this teacher, in their language for the labels: { title, steps: [markdown], links: [path],
 *  go?: { pageType, id } } | { error }. Links are only the teacher's own pages. */
export async function howTo(u, task, { page = {}, lang = 'en', name = s => s } = {}) {
  const h = HELP[task];
  if (!h || !(await tasksFor(u)).includes(task)) return { error: `Unknown task. Tasks: ${(await tasksFor(u)).join(', ')}.` };
  if (h.when && !(await on(h.when, u))) return { error: 'That is not turned on for this account.' };
  // The button names as the teacher sees them (docs/decisions.md "Teachers say activities (30 Nov 2026)").
  const t = teacherT(tFor(lang));
  const place = await placeOf(u, page);
  const links = new Set();
  const out = [];
  const label = s => s.replace(/\{b:([A-Za-z0-9_.-]+)\}/g, (m, k) => `**${t(k)}**`);
  // No school yet: a school comes first (a teacher makes theirs, an admin approves a join).
  if ((h.need === 'school' || h.need === 'class') && !place.school) {
    const p = PAGES.makeSchool; links.add(p);
    return { title: h.title, steps: [`Open [your school setup](${p}) and make your school, or join your school there.`, 'Then ask me again, and I can take it from there.'], links: [...links], noSchool: true };
  }
  if (h.admin && place.school && place.school.role !== 'admin') {
    const p = pathOf('school', place); links.add(p);
    return { title: h.title, steps: [`Open [your school's page](${p}).`, 'Only your school admin can change this: ask them, and say what you need changed.'], links: [...links], adminOnly: true };
  }
  // Making a class where only admins may (the same rule as My classes' New class): ask an admin.
  if (h.action === 'createClass' && !(await someAsync(place.schools, async x => await S.canCreateClass(u, x.id)))) {
    const p = pathOf('classes', place); links.add(p);
    return { title: h.title, steps: [`Open [your classes](${p}).`, 'At your school only a school admin can make classes: ask them to make the class and add you as its teacher.', `Then open it from your classes and tap **${t('dash.entry.teacher')}**.`], links: [...links], denied: true };
  }
  // A class task without one class in mind: open the list first; the class's own links then become plain words.
  const needsPick = h.need === 'class' && !place.cls;
  if (needsPick) {
    if (!place.classes.length) {
      const p = pathOf('classes', place); links.add(p);
      out.push(`Open [your classes](${p}) and make a class first: tap **${t('school.class.new')}**.`);
    } else {
      const p = pathOf('classes', place); links.add(p);
      out.push(`Open [your classes](${p}) and open the class.`);
    }
  }
  // Own accounts (the class's school's setting, as its Students tab says it).
  const ownSchool = place.cls ? await S.getSchool(place.cls.school_id) : place.school;
  const own = ownSchool ? !!S.settingsOf(ownSchool).allowOwnAccounts : true;
  // The Hub's windows for this teacher (a win: true step only with them, win: false only without).
  const win = !!(u && hubWindowsFor(u));
  for (const s of h.steps) {
    if (s.own !== undefined && s.own !== own) continue;
    if (s.win !== undefined && s.win !== win) continue;
    let text = label(s.text).replace(/\{site\}/g, site());
    if (s.page && needsPick && PAGES[s.page].includes(':class')) {
      // The class is open already (the step above): say which tab or button instead of a link.
      const tab = PICKED_TAB[s.page];
      if (!tab) continue;
      text = `Tap **${t(tab)}**.`;
    } else if (s.page) {
      const p = pathOf(s.page, place);
      if (!p) continue;
      links.add(p); text = text.replace('{link}', `[${name(s.link)}](${p})`);
    }
    out.push(text);
  }
  const go = h.go && place.cls && (h.go !== 'dashboard' || (await D.isTeacher(u, await S.getClass(place.cls.id)))) ? { pageType: h.go === 'progress' ? 'class' : h.go, id: place.cls.id } : null;
  return { title: h.title, steps: out, links: [...links], ...(go ? { go } : {}), ...(h.action ? { action: h.action } : {}) };
}

/** Every link and label in the map, for the tests: [{ task, page, path }] and [locale key]. */
export const allPages = () => [...new Set(Object.values(HELP).flatMap(h => h.steps.map(s => s.page).filter(Boolean)))];
export const allLabels = () => [...new Set([...Object.values(HELP).flatMap(h => h.steps.flatMap(s => [...s.text.matchAll(/\{b:([A-Za-z0-9_.-]+)\}/g)].map(m => m[1]))), ...Object.values(PICKED_TAB), ...EXTRA_LABELS])];
