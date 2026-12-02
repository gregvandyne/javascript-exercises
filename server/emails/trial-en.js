// The Teacher plan trial emails in English (docs/decisions.md "Trial emails"). The owner approved this copy (November
// 2026); changes from it are marked "accuracy", "owner's request" or "update (Nov 2026)" here and in the decisions entry.
// Another language is a file like this one (server/emails/trial-<locale>.js) registered in
// server/services/email-templates.js; until a language has one, its teachers get English.
//
// Blocks: { p } a paragraph, { ol } / { ul } a list, { cta: { label, path } } a button to a page of the site (UTM
// parameters are added), { tour } the walkthrough-call offer. Inside text: **bold**, and {firstName} / {trialEndDate} / {trialDays}.
// An email address in the text becomes a mailto link in the HTML part.
// A block, or a list item written { li, when, unless }, may depend on what is true for this teacher today
// (email-templates.js FEATURES, filled in by services/nudges.js renderFor): `when` names features that must all be on,
// `unless` features that must all be off. hasClass: the teacher teaches a class; classroom: Google Classroom sync is on
// (GOOGLE_CLASSROOM with Sign in with Google); tools: the teaching tools, the Manipulatives and Figures, are on (paid
// plans public, MANIPULATIVES and FIGURES on; free for every teacher since docs/decisions.md "Manipulatives and Figures
// free for every teacher (29 Nov)", so no line calls them a Teacher plan extra); chat: the Oomba chat is on for them
// (COMPANION, paid plans public, their school hasn't turned it off). A feature not given is off, so a line about it is
// left out rather than promised.
//
// update (Nov 2026): the whole sequence was checked against the app as it is after "Focus: teaching tools first",
// "Classroom focus: the Builder without the kit", "Learn and Read" and "No public games" (docs/decisions.md). The Hub (once Homeroom) is
// not mentioned anywhere: it is not launched (HOMEROOM plus HOMEROOM_USERS; privacy update and lawyer review first).
// update (Nov 2026, welcome refresh): except in the welcome, and only for a teacher who can open the Hub today (the
// `hub` feature: services/homeroom.js canUse), so it never promises the Hub to anyone it is not open to.

// Owner's request (November 2026): offer a walkthrough call in #1, #2 and #5, and a short line in #3.
const TOUR = "Want a quick tour? I'm happy to hop on a 15-minute call and walk you through the platform. Just reply with a couple of times that work.";
// update (Nov 2026): Google Classroom's connect is one consent from the class page (the class header's Connections),
// and only while Classroom sync is on in production.
const CLASSROOM = 'Using Google Classroom? Connect it from your class page to bring in your roster and send grades back.';

export default {
  locale: 'en',
  dateLocale: 'en-US',
  greeting: 'Hi {firstName},',
  greetingNoName: 'Hi there,',
  signFull: ['Greg', 'Founder, Oomba Academy'],
  signShort: ['Greg'],
  footerWhy: "You're getting this because you started a free trial on Oomba Academy",
  unsubscribe: 'Unsubscribe',
  steps: {
    welcome: {
      // update (Nov 2026): the owner's naming: for teachers a single game is now a "lesson" (multi-step Lessons are
      // "lesson plans"); students still see games. Was "Your first game" / "Paste a lesson, get a game ...".
      // update (Nov 2026, welcome refresh): what the product is today ("The one classroom tool for everything", the
      // homepage): what to do first, in order: a class, the Hub, a handout, a manipulative, Ask Oomba. Each tool's line
      // only when this teacher has it (features hub, tools, chat); without the Hub, the lesson-and-live path as before.
      // Was "You're in! Your first lesson takes 2 minutes" / "Paste what you already teach, get a lesson your class will
      // beg to play." and "The fastest way to see what Oomba can do:".
      subject: "You're in! Here's what to do first",
      preview: 'Your first ten minutes on Oomba Academy, step by step.',
      sign: 'full',
      blocks: [
        // update (Nov 2026): the trial starts by itself at sign-up now (no "Start free trial" step), so "is on" names
        // the Teacher plan and says there is nothing to set up.
        { p: "Welcome to Oomba Academy, the one classroom tool for everything! Your {trialDays}-day free trial of the Teacher plan is on, with nothing to set up. There's no card on file, so nothing happens unless you decide to stay." },
        { p: "Here's what to do first:" },
        { ol: [
          // update (Nov 2026): the sign-up's "Add your classes" step is required and comes before the trial starts, so
          // most trial teachers already have a class: they get "share the code" instead of "make a class". The class's
          // Students tab also makes school accounts with printable login cards from typed names.
          { li: "**Bring your students in:** your class is ready. Share its join code, or type your students' names to print login cards. No student emails needed.", when: 'hasClass' },
          { li: "**Make a class:** it takes a minute. Share its join code, or type your students' names to print login cards. No student emails needed.", unless: 'hasClass' },
          // The Hub (welcome refresh): the class's shared board, when this teacher can open it.
          { li: '**Open the Hub:** your shared class board, with a desk for every student. Tap an activity, a live activity or a math tool, then a desk, a group or the whole class to hand it out.', when: 'hub' },
          // update (Nov 2026): the Builder no longer turns a lesson into a game you can host live (its classroom games
          // are played on the board or on each device; "Classroom focus"). "Turn a lesson into a game" (/teach/make) is
          // the path that matches these words: paste or upload a lesson, Oomba drafts questions, you check them, then
          // "Host a live game now".
          // update (Nov 2026): "lesson" for a single game (the owner's naming); the step doesn't quote a button label.
          { li: '**Build an activity from what you teach:** paste your notes, or upload them as a PDF. Oomba drafts the questions, and you check every answer before students see them.', unless: 'hub' },
          { li: '**Host it live:** run it from your screen as a warm-up or exit ticket. Students join with a code on any device.', unless: 'hub' },
          // update (2 Dec 2026): a how-to video per tool (not per task); in the Hub, Start with my class puts the tool on
          // every desk (docs/decisions.md "Hub: Start with my class"), so no separate page to show it to the class.
          { li: '**Try a manipulative:** fraction tiles, base ten blocks, geoboards and more. 18 tools, each with a how-to video, and 300 K-8 tasks.', when: 'tools', unless: 'hub' },
          { li: '**Try a manipulative:** fraction tiles, base ten blocks, geoboards and more: 18 tools, each with a how-to video, and 300 K-8 tasks. Open one in the Hub and tap Start with my class to put it on every desk.', when: ['tools', 'hub'] },
          { li: "**Ask Oomba:** tell it what you're teaching. It plans your day, makes a worksheet in Figures or sets up a math board, and you confirm anything that matters.", when: 'chat' },
        ] },
        { p: CLASSROOM, when: 'classroom' },
        // update (Nov 2026): was /build (the Builder's own page); the steps above are /teach/make's. With the Hub: My
        // classes, where each class opens on its Hub.
        { cta: { label: 'Open my classes →', path: '/teach' }, when: 'hub' },
        // update (2 Dec 2026): "activity", not "lesson" (docs/decisions.md "Teachers say activities (30 Nov 2026)").
        { cta: { label: 'Build my first activity →', path: '/teach/make' }, unless: 'hub' },
        // update (30 Nov): the Manipulatives and Figures are free for every teacher (docs/decisions.md "Manipulatives
        // and Figures free for every teacher (29 Nov)"), under Teaching tools in the teacher's top bar.
        { p: 'The Manipulatives and Figures are free for every teacher, under **Teaching tools** in your top bar. Figures makes worksheets and tests from figures drawn to scale, with the answers worked out.', when: 'tools' },
        // update (2 Dec 2026): the Class screen by its name (a class's tab, next to Overview and the Hub).
        { p: 'Every class also gets the Class screen, free: a class dashboard for the projector, with timers, your schedule, class jobs and points.' },
        { tour: TOUR },
        { p: 'Questions? Just reply, it comes straight to me. For anything time-sensitive, email Greg@oomba.ai.' },
      ],
    },
    // Sent on day 2 only to a teacher with no class yet (services/nudges.js skipReason 'has_class').
    class: {
      subject: 'Your class is one code away',
      preview: 'Students join in seconds, with no email addresses needed.',
      sign: 'short',
      blocks: [
        { p: "Quick nudge: you haven't set up a class yet, and that's where Oomba comes alive." },
        // update (Nov 2026): login cards from typed names are the other way in (the class's Students tab).
        { p: "Make a class, then share its join code or type your students' names to print login cards. It works on Chromebooks, iPads and phones, right in the browser." },
        { p: CLASSROOM, when: 'classroom' },
        // update (Nov 2026): every class has a Class dashboard (no plan needed); these are four of its widgets.
        { p: 'Every class also comes with the Class screen, a class dashboard for your board, with a timer, your schedule, class jobs and points.' },
        // accuracy: the approved "It's the moment most teachers tell us the room lights up" is a claim we can't back yet.
        // update (Nov 2026): "host a lesson live" (the owner's naming) for "try a live game".
        // update (2 Dec 2026): "activity", not "lesson"; live activities start in the class's Hub (docs/decisions.md
        // "Live games start in the Hub"), where the class's students join from their desks.
        { p: "Then start a live activity from your class's Hub tomorrow as a 5-minute warm-up. Students join from their desks, and it's often the moment the room lights up.", when: 'hub' },
        { p: "Then host a live activity tomorrow as a 5-minute warm-up. It's often the moment the room lights up.", unless: 'hub' },
        { cta: { label: 'Set up my class →', path: '/teach' } },
        { tour: TOUR },
      ],
    },
    ideas: {
      // update (Nov 2026): was "3 ways teachers are using Oomba this week", a claim about what teachers do that we
      // have no numbers behind; and its preview named student-built games, which this email no longer leads with.
      subject: '3 easy wins for your week',
      preview: 'A live warm-up, a hands-on activity and a story to share.',
      sign: 'short',
      blocks: [
        { p: 'Here are three easy wins for your week:' },
        { ul: [
          // update (Nov 2026): "Turn a lesson into a game" by name, the path that hosts live (see the welcome).
          "**Monday warm-up:** paste last week's notes into a new activity and host it live. Retrieval practice that feels like play.",
          // update (Nov 2026): the teaching tools come first since "Focus: teaching tools first". Live rooms: each
          // student works on their own board while the teacher watches.
          // update (2 Dec 2026): with the Hub, a tool goes to the class from the Hub's board (Start with my class).
          { li: '**Hands-on math:** open the Manipulatives from Teaching tools. Put a board on the screen, or start a live room where every student works on their own board.', when: 'tools', unless: 'hub' },
          { li: "**Hands-on math:** open a manipulative in your class's Hub and tap Start with my class. Every student works on their own board while you watch.", when: ['tools', 'hub'] },
          // update (Nov 2026): without the tools, the Builder's review game. "Paste your unit's key ideas" stays true
          // (the Builder's lesson step takes a file or a description); the games are plain classroom formats now.
          { li: "**Review day:** add your unit's notes in Build activities and make a review activity for the board, like a quiz, bingo or a memory match.", unless: 'tools' },
          // update (Nov 2026): replaces "Students as makers ... swap and play": the Story Library (Read) and its book
          // maker, open to every teacher, are what the app now offers here.
          '**Story time:** pick a picture book from the Story Library, read it together or assign it, or make your own book with Oomba.',
        ] },
        // update (Nov 2026): the courses paragraph is gone. COURSES is off in production ("Focus: teaching tools
        // first"): Number Quest, CS Quest and Cyber Defenders answer 404 and are not on /learn. In its place, the Oomba
        // chat (searchGames, searchBooks, startBuild, the book maker), for teachers who have it.
        { p: 'Planning the week? Ask Oomba, the chat on your teacher pages. It can suggest activities and books for your topic and grade, and start an activity or a book with you.', when: 'chat' },
        // update (Nov 2026): was "Explore courses →" to /learn (no courses there now).
        { cta: { label: 'Try the Manipulatives →', path: '/manipulatives' }, when: 'tools' },
        { cta: { label: "Make Monday's warm-up →", path: '/teach/make' }, unless: 'tools' },
        { tour: "Prefer a guided tour? Reply and we'll find 15 minutes." },
      ],
    },
    ending: {
      subject: 'Your trial ends in 3 days',
      // update (Nov 2026): classes, games and progress are kept with or without the plan (the trial ends by Stripe
      // cancelling it: only the plan's extras stop, nothing is deleted or locked). The preview said otherwise.
      preview: 'Keep the Teacher plan for one simple yearly price.',
      sign: 'short',
      blocks: [
        { p: 'Your free trial ends on **{trialEndDate}**.' },
        // update (Nov 2026): was "To keep everything (your classes, the games you've made, your students' progress) add
        // a card", which #5 contradicts ("your classes are saved"). Now: what the plan keeps, then what stays anyway.
        // update (30 Nov): the Manipulatives and Figures are free for every teacher, so they are not among the extras.
        { p: "To keep the Teacher plan's extras (the Oomba chat and more Builder messages a day for you and your classes), add a card and stay on the plan.", when: 'chat' },
        { p: "To keep the Teacher plan's extras, like more Builder messages a day for you and your classes, add a card and stay on the plan.", unless: 'chat' },
        { p: 'The Manipulatives and Figures stay free for every teacher.', when: 'tools' },
        { p: "It's one yearly price for unlimited students, with no per-student fees. Your classes, the activities you've made and your students' progress stay either way." },
        { p: "If your school would rather pay by invoice or purchase order, just reply and I'll set it up." },
        // update (Nov 2026): was "Keep my classes →" (they are kept anyway).
        { cta: { label: 'Keep the Teacher plan →', path: '/me/settings#teacher-plan' } },
        { p: "Not the right fit? No problem. Nothing is charged, and I'd love to hear what was missing (just hit reply)." },
      ],
    },
    ended: {
      subject: 'Your trial has ended, but your classes are saved',
      preview: 'Pick up right where you left off, anytime.',
      sign: 'short',
      blocks: [
        { p: "Your Oomba trial has ended. Nothing was charged. Your classes and activities are saved, so if you come back, everything's right where you left it." },
        // update (Nov 2026): what stops, and that students are never cut off ("Students never pay": an assigned Figure
        // step and a running Manipulatives room keep working when the plan lapses).
        // update (30 Nov): the Manipulatives and Figures are free for every teacher, so they stay open.
        { p: "The Teacher plan's extras are paused for now. The Manipulatives and Figures stay free for every teacher, and anything you already assigned keeps working for your students.", when: 'tools' },
        // update (Nov 2026): was "Reactivate my classes →": the classes never stopped. /trial offers a used trial
        // "Get the Teacher plan".
        { cta: { label: 'Get the Teacher plan →', path: '/trial' } },
        { tour: TOUR },
        { p: 'And if something got in the way, reply and tell me. I read every message.' },
      ],
    },
    // update (Nov 2026): "games" became "lessons" in #4, #5 and the thank-you (the owner's naming); update (2 Dec 2026):
    // "activities" since docs/decisions.md "Teachers say activities (30 Nov 2026)".
    // On conversion the sequence stops and this goes instead (the owner's brief: "a short thank-you"; new copy).
    thanks: {
      subject: "You're all set!",
      preview: 'Thanks for staying with Oomba Academy.',
      sign: 'short',
      blocks: [
        { p: "Thank you for staying with Oomba Academy! You're on the Teacher plan now, and your classes, activities and students' progress carry on just as they are." },
        { p: "If there's anything you'd like to see in Oomba, or anything that gets in your way, just reply. It comes straight to me." },
        { cta: { label: 'Go to my classes →', path: '/teach' } },
      ],
    },
  },
};
