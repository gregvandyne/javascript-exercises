# Read-modify-write sites for the race audit (PR 2e)

docs/plans/zero-downtime-deploys.md, PR 2e. The functions below read the database and then write, without one
transaction around both (listed by the PR 2c/2d codemod as it moved each file, following the file's own helpers). On
SQLite a write outside a transaction still runs one at a time, but the read and the write are separate steps, so two
requests can interleave between them; on Postgres two transactions can also run at once. Each needs an atomic update,
an upsert, or the read moved inside a `tx` with `SELECT ... FOR UPDATE` (or a unique key that makes the second insert
fail cleanly). "(anonymous)" is a route handler or callback in that file.

Also, beyond this list:
- `services/dash.js` `ensureLayouts`: `tx` opens BEGIN IMMEDIATE only on SQLite; on Postgres two first visits can both
  insert the default layouts (needs a unique key and an upsert).
- The Builder's follow-ups and the reply's parts keep their order in the chat because `tx` takes its lock in call order
  (`builder/chat.js` `appendChat`); on Postgres the chat row needs `SELECT ... FOR UPDATE` or one writer per game.
- `await Promise.all(list.map(async ...))` whose callback writes: on SQLite the calls run one at a time in call order;
  on Postgres they run in parallel.

## By file (90 files, 477 functions)

- `server/auth.js`: changeUsername, createGuest, notePasswordLength, sessionMiddleware, startSession
- `server/builder/chat.js`: saveChat
- `server/builder/uploads.js`: saveUpload
- `server/builder/usage.js`: takeTurn
- `server/routes/admin.js`: (anonymous)
- `server/routes/games.js`: (anonymous)
- `server/services/account-delete.js`: adminDeleteAccount, deleteAccount
- `server/services/admin-alerts.js`: deliver, runDue, sendTest
- `server/services/billing.js`: (anonymous), applySubscription, processEvent
- `server/services/chat.js`: recordBlocked, report, send
- `server/services/checkout.js`: (anonymous), endOpenSession
- `server/services/classlive-results.js`: forgetUser, retention
- `server/services/classlive-sets.js`: archiveSet, copySet, createSet, updateSet
- `server/services/classlive-settings.js`: saveBankPref, savePrefs, saveQuickPref
- `server/services/classlive-teams.js`: saveClassPlan, saveClassTeams
- `server/services/companion-book.js`: start
- `server/services/companion-build.js`: act
- `server/services/companion-settings.js`: setPrefs
- `server/services/companion-tools.js`: addVersion, ensureBase, saveBoard, saveSheet, startFromPage
- `server/services/companion.js`: (anonymous), act, addDoc, addImage, applyAll, askPick, assignPick, bookAct, deletePast, dismissSheet, ensureChat, moveCard, openPast, prune, reset, resume, setOpen, setWeb, trimHistory
- `server/services/courses.js`: applyPendingWins
- `server/services/dash-calendar.js`: connectFeed, dropFeed, forgetFeedsOf
- `server/services/dash.js`: addLink, answerCheck, buildCheck, createCheck, createLayout, deleteLayout, dropTimers, endCheck, endPush, ensureLayouts, forgetUser, goalAction, helpAsk, helpTeacher, hidePush, liveState, passStudent, passTeacher, pickerAction, pointsAction, postPoint, publishPins, push, removeLink, removePicture, retimeTimers, saveCheck, savePdf, savePicture, saveStudent, setMood, stage5Live, timerAction, updateLayout, useLayout
- `server/services/digest.js`: claim, runDue
- `server/services/email.js`: send
- `server/services/family.js`: adminUnlink, answer, childLeaves, createChildAccount, createCode, ensureFamily, redeem, removeChild, unlinkAll
- `server/services/figures-chat.js`: applyPlan, undoPlan
- `server/services/figures-steps.js`: draftedStep, saveToLesson
- `server/services/figures.js`: addItem, createWorksheet, deleteItem, deleteWorksheet, draftTest, draftWorksheet, moveItem, regenItem, savePreset, swapItem, updateItem, updateWorksheet
- `server/services/flash-pics.js`: (anonymous), paint, pruneUnused, upload
- `server/services/flash-share.js`: hide, setShare
- `server/services/friends.js`: accept, addByCode, codeOf
- `server/services/game-folders.js`: addGame, addItem, copyFolder, createFolder, deleteFolder, moveFolder, orderFolders, orderGames, removeGame, removeItem, renameFolder, shareFolder
- `server/services/game-sets.js`: dropFlashPics, duplicate, insert, remove, rename, save
- `server/services/games.js`: endPlay, restoreVersion, submitScore, toggleLike, updateMeta
- `server/services/gclassroom.js`: accessToken, announce, announcePoint, autoGrades, autoRoster, disconnect, forgetUser, importRoster, link, publish, sendGrades, setAuto, setTopicName, settleLeaver, topicFor, unannouncePoint, unlink, updateScopes, withToken
- `server/services/google.js`: applyClassroomPending, applyInvites, createClassInvites, createStaffInvite, decide, unlink, upsertInvite
- `server/services/grammar-lab.js`: (anonymous), answerRun, markRoomPassed, readRun, roomOpen, roomSave, startRun
- `server/services/homeroom-aides.js`: accept, addStaff, invite, renew
- `server/services/homeroom-attendance.js`: answerAsk, ask, mark
- `server/services/homeroom-handouts.js`: handOut, handOutGrammar, handOutTask, setFeedback, setGrade
- `server/services/homeroom-lessons.js`: deleteLesson, duplicateLesson, saveLesson
- `server/services/homeroom-live.js`: lowerHand, moveLine, raiseHand, teacherHands
- `server/services/homeroom-look.js`: listFor
- `server/services/homeroom-marks.js`: saveMine
- `server/services/homeroom-plan.js`: runAction, savePlan, usePlan
- `server/services/homeroom-present.js`: setPresent
- `server/services/homeroom-reading.js`: answer, choose, handOutReading, progress, quiz, saveK2Notes, saveNotes
- `server/services/homeroom-signin.js`: (anonymous), checkPictures, markDevice, openSignin, setMode, unlock
- `server/services/homeroom-sub.js`: createLink, markSeen, revoke
- `server/services/homeroom-supports.js`: setSimple
- `server/services/homeroom-tools.js`: handOutTool, keepOpen, removeTool, roomOf, storedOf, takeAllOff
- `server/services/homeroom-week.js`: dayAction
- `server/services/homeroom.js`: (anonymous), save, saveDoodle, saveSeats, saveTeams, setLive
- `server/services/hub-files.js`: keep, remove, setBoard
- `server/services/lesson-templates.js`: materialise, resetLesson
- `server/services/lessons.js`: addFiguresStep, addGrammarStep, addManipStep, addProofStep, addQuizStep, addStep, assign, assignAgain, copyLesson, createFolder, createLesson, deleteFolder, deleteLesson, deleteStep, deleteUnit, moveFolder, moveLesson, renameFolder, renameUnit, reorderAssignment, reorderFolder, reorderLesson, reorderStep, reorderUnit, setStudents, shift, unassign, updateAssignment, updateLesson, updateStep
- `server/services/library.js`: answer, assignStory, freshForAssignment, progress, upsertRead
- `server/services/manip-drafts.js`: (anonymous), recover, seen, setStep, start
- `server/services/manip-tasks.js`: practiceCheck
- `server/services/manipulatives.js`: addRecent, autosave, createSession, deleteBoard, deleteSession, duplicateBoard, end, join, keepStep, loadBoard, openBoard, pace, prune, push, renameBoard, renameSession, reopen, saveArea, saveBoard, showWork, step, teacherView
- `server/services/moderation.js`: banSender, banUser, dismissChatReport, hideMessage, unbanUser
- `server/services/notebook.js`: (anonymous), addTabRow, ensure, handoutPage, mine, savePage, tabs
- `server/services/nudges.js`: (anonymous), runDue
- `server/services/number-quest-placement.js`: answerRun, confirmRetake, finishEarly, overrideStartNode, recordStartCheck, savePlacement, setPlacementDisabled, startRun
- `server/services/number-quest-progress.js`: award, completeLap
- `server/services/oomba-chat.js`: (anonymous), addTurn, current, dismiss, end, recover, removeTurn, send, setStep, undo
- `server/services/oomba-jobs.js`: idle, pump, setCard, start
- `server/services/plan-asks.js`: ask
- `server/services/playthrough.js`: ensure
- `server/services/progress.js`: answer, backfillOutof, courseStep, figuresAnswer, gameProgress, gameScore, gameStarted, gameTime, manipAnswer, markDone, proofAnswer, proofHint, quizAnswer, review, storyStep, upsert
- `server/services/proof-ai.js`: draftPassages, scanPassage, whyLines
- `server/services/proof-chat.js`: (anonymous), applied, chatFor, send
- `server/services/reading-fluency.js`: addOombaPassage, addPassage, copyStarter, correctReading, estimatePassageLevel, refreshLevels, removePassage, removeReading, saveReading, updatePassage
- `server/services/rubrics.js`: copyRubric, createRubric, deleteRubric, saveScore, updateRubric
- `server/services/school-billing.js`: (anonymous), cancelRequest, closeRequest, requestInvoice
- `server/services/school-delete.js`: deleteSchool
- `server/services/school-requests.js`: close, createForSchool, createRequest, reopen
- `server/services/schools.js`: addMember, addToClass, answerInvite, approveRequest, archiveClass, cancelInvite, createClass, createSchoolAccount, declineRequest, deleteClass, inviteStaff, mergeSchoolAccount, moveStudent, newCode, notStaff, removeMember, requestJoin, updateClass, updateMember, updateSchool
- `server/services/shots.js`: takeShot
- `server/services/smoke-seed.js`: smokeSeed
- `server/services/sparks.js`: endPack, giveBack, grant, handleEvent, packForSession, refundPack, revoke, take
- `server/services/staff-email-invites.js`: answer, cancelInvite, createInvite, renewInvite
- `server/services/standards-ccss.js`: addTag
- `server/services/story-jobs.js`: create, decide, finishRemake, recover, requestRemake
- `server/services/storybook-draw.js`: (anonymous), drawJob, queueBook, redraw, repaint, retryHeld
- `server/services/storybook.js`: addPic, applyBook, deleteBook, duplicateBook, forgetUser, progress, pruneEmpty, removePic, renameBook, retryDraft, saveBook, sendMessage, setShared, undoChange
- `server/services/teacher-plan.js`: (anonymous), assignSeat, saveTrialEmail
- `server/services/team.js`: (anonymous), reply, sendAnnouncement, sendDirect, sendWelcome, unsendAnnouncement, unsendDirect, welcomeTeacher
- `server/services/tts.js`: cached, cleanup, synthesize
