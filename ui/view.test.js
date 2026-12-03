// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import {
  TIMER_PRESETS,
  classTimerLeft,
  menuOf,
  phaseOf,
  problemOf,
  questionClock,
  questionsForMenu,
  reactionsOf,
  rememberPrompt,
  resultsOf,
  resultsUntilAfter,
  rosterOf,
  stripOf,
  studioUrl,
} from "./view.js";

const NOW = Date.parse("2026-12-03T16:00:00.000Z");

/** @param {Record<string, unknown>} [over] */
function status(over = {}) {
  return {
    id: "sess-1",
    title: "Wednesday lecture",
    status: "live",
    joinCode: "ABCD",
    participantCount: 28,
    serverNow: "2026-12-03T16:00:00.000Z",
    prompt: "What is a BST?",
    nextPrompt: "Draw one",
    open: null,
    bars: [],
    result: null,
    confidence: null,
    roster: null,
    reactions: {
      counts: { got_it: 1, lost: 0, slow_down: 2, example: 0 },
      recent: { got_it: 1, lost: 0, slow_down: 2, example: 0 },
      lastTarget: { label: "What is a BST?" },
      spike: null,
    },
    askConfidence: false,
    allowReactions: true,
    anonymous: false,
    showLiveBars: false,
    timerEndsAt: null,
    questions: [
      { id: "q1", prompt: "What is a BST?" },
      { id: "q2", prompt: "Draw one" },
    ],
    notice: null,
    ...over,
  };
}

const idleCtx = { now: NOW, resultsUntil: 0, closedPrompt: "" };

test("idle shows the current question, the next one, and who has joined", () => {
  const strip = stripOf(status(), idleCtx);
  assert.equal(strip.phase, "idle");
  assert.equal(strip.prompt, "What is a BST?");
  assert.equal(strip.next, "Next: Draw one");
  assert.equal(strip.meta, "28 joined");
  assert.equal(strip.joinCode, "ABCD");
  assert.equal(strip.action.label, "Start");
  assert.equal(strip.action.disabled, false);
  assert.equal(strip.meter, null);
});

test("running shows the countdown and how many have answered", () => {
  const open = {
    questionId: "q1",
    prompt: "What is a BST?",
    responseCount: 18,
    openedAt: "2026-12-03T15:58:00.000Z",
    closesAt: "2026-12-03T16:01:24.000Z",
  };
  const strip = stripOf(status({ open, prompt: "What is a BST?", result: null }), idleCtx);
  assert.equal(strip.phase, "running");
  assert.equal(strip.prompt, "What is a BST?");
  assert.equal(strip.next, "");
  assert.equal(strip.meta, "1:24 left · 18 of 28 answered");
  assert.equal(strip.action.label, "Stop");
  assert.equal(strip.meter, 64);
  assert.equal(questionClock(open, NOW), "1:24 left");
});

test("an untimed question counts up instead of down", () => {
  const open = {
    prompt: "What is a BST?",
    responseCount: 3,
    openedAt: "2026-12-03T15:59:48.000Z",
    closesAt: null,
  };
  const strip = stripOf(status({ open, participantCount: 10 }), idleCtx);
  assert.equal(strip.meta, "0:12 · 3 of 10 answered");
});

test("after Stop the results open and the button is Start next", () => {
  const closed = status({
    prompt: "Draw one",
    nextPrompt: null,
    open: null,
    result: { percentCorrect: 62, correctCount: 11, responseCount: 18, needsReview: false },
    bars: [
      { label: "A tree", count: 11, percent: 61, correct: true },
      { label: "A list", count: 7, percent: 39, correct: false },
    ],
    confidence: [
      { label: "Guessing", total: 2, right: 1, wrong: 1 },
      { label: "Unsure", total: 4, right: 3, wrong: 1 },
      { label: "Sure", total: 12, right: 7, wrong: 5 },
    ],
  });
  const ctx = { now: NOW, resultsUntil: NOW + 1000, closedPrompt: "What is a BST?" };
  assert.equal(phaseOf(closed, ctx), "after");
  const strip = stripOf(closed, ctx);
  assert.equal(strip.prompt, "What is a BST?");
  assert.equal(strip.next, "Next: Draw one");
  assert.equal(strip.meta, "62% correct");
  assert.equal(strip.action.label, "Start next");
  const results = resultsOf(closed, ctx);
  assert.equal(results.show, true);
  assert.equal(results.headline, "62% correct");
  assert.equal(results.review, false);
  assert.deepEqual(
    results.bars.map((bar) => bar.correct),
    [true, false],
  );
  assert.deepEqual(results.confidence, [
    "Guessing: 1 right, 1 wrong",
    "Unsure: 3 right, 1 wrong",
    "Sure: 7 right, 5 wrong",
  ]);
  assert.equal(resultsOf(closed, { ...ctx, resultsUntil: NOW - 1 }).show, false);
});

test("a needs-review result keeps the flag next to the percent", () => {
  const closed = status({
    result: { percentCorrect: null, correctCount: 0, responseCount: 4, needsReview: true },
  });
  const results = resultsOf(closed, { now: NOW, resultsUntil: NOW + 1, closedPrompt: "" });
  assert.equal(results.headline, "Ungraded");
  assert.equal(results.review, true);
});

test("a spike highlights the reaction counts, including zeros", () => {
  const live = status({
    reactions: {
      counts: { got_it: 0, lost: 7, slow_down: 1, example: 0 },
      lastTarget: { label: "Slide 4" },
      spike: { kind: "lost", count: 7, text: "Lost: 7, slow down?" },
    },
  });
  const reactions = reactionsOf(live);
  assert.equal(reactions.show, true);
  assert.equal(reactions.spike?.text, "Lost: 7, slow down?");
  assert.equal(reactions.target, "Slide 4");
  assert.deepEqual(
    reactions.items.map((item) => `${item.label} ${item.count}`),
    ["Got it 0", "Lost 7", "Slow down 1", "Example 0"],
  );
  assert.equal(reactionsOf(status({ reactions: null })).show, false);
});

test("the answered list is codes only, and anonymous questions stay counts", () => {
  const chips = rosterOf(
    status({
      open: { prompt: "What is a BST?", responseCount: 1, openedAt: "2026-12-03T15:59:00.000Z" },
      roster: [
        { code: "BB22", answered: false, inRoom: true },
        { code: "AA11", answered: true, inRoom: false },
      ],
    }),
  );
  assert.equal(chips.kind, "chips");
  assert.deepEqual(
    chips.chips.map((chip) => chip.text),
    ["BB22", "AA11 away"],
  );
  assert.equal("answer" in chips.chips[0], false);
  assert.equal(
    rosterOf(status({ open: { prompt: "What is a BST?" }, roster: null })).text,
    "Counts only for this question.",
  );
  assert.equal(rosterOf(status()).text, "Nobody is answering yet.");
});

test("More sends the toolbar control bodies the server accepts", () => {
  const menu = menuOf(status({ askConfidence: true, allowReactions: false }), {
    endArmed: false,
    now: NOW,
  });
  assert.deepEqual(menu.confidence.body, { askConfidence: false });
  assert.equal(menu.confidence.label, "Confidence is on");
  assert.deepEqual(menu.reactions.body, { allowReactions: true });
  assert.equal(menu.reactions.label, "Reactions are off");
  assert.deepEqual(menu.anonymous.body, { anonymous: true });
  assert.deepEqual(menu.endBody, { end: true });
  assert.equal(menu.endLabel, "End class");
  assert.deepEqual(menu.clearSpike, { clearReactionSpike: true });
  assert.deepEqual(menu.showOnScreen, { showLiveBars: true });
  for (const preset of TIMER_PRESETS) {
    const seconds = preset.body.timerSeconds;
    assert.ok(seconds === null || (Number.isInteger(seconds) && seconds >= 10 && seconds <= 3600));
  }
  assert.equal(
    menuOf(status(), { endArmed: true, now: NOW }).endLabel,
    "End class now",
  );
});

test("other questions prefer the slide list when Start could not choose", () => {
  const groups = questionsForMenu(status(), [
    { id: "q1", prompt: "What is a BST?", slideLabel: "Slide 4 · Trees" },
  ]);
  assert.equal(groups[0].heading, "On this slide");
  assert.equal(groups[0].questions[0].slideLabel, "Slide 4 · Trees");
  assert.deepEqual(
    groups[1].questions.map((question) => question.id),
    ["q2"],
  );
});

test("the class timer is separate from the question countdown", () => {
  assert.equal(classTimerLeft("2026-12-03T16:02:05.000Z", NOW), "2:05 left");
  assert.equal(classTimerLeft("2026-12-03T15:59:00.000Z", NOW), "");
  assert.equal(menuOf(status({ timerEndsAt: "2026-12-03T16:00:30.000Z" }), {
    endArmed: false,
    now: NOW,
  }).timerLeft, "0:30 left");
});

test("closing a question on the server opens results; the first poll does not", () => {
  const running = status({ open: { prompt: "What is a BST?", responseCount: 1, openedAt: "" } });
  const closed = status({
    open: null,
    result: { percentCorrect: 50, correctCount: 1, responseCount: 2, needsReview: false },
  });
  assert.equal(resultsUntilAfter(null, closed, NOW), 0);
  assert.equal(resultsUntilAfter(running, closed, NOW), NOW + 15_000);
  assert.equal(rememberPrompt(running, ""), "What is a BST?");
  assert.equal(rememberPrompt(closed, "What is a BST?"), "What is a BST?");
});

test("PowerPoint, the server, and an ended class each get one sentence", () => {
  const paired = { paired: true, fetchError: false, reading: { state: "slide" }, status: status() };
  assert.equal(problemOf(paired).show, false);
  assert.equal(problemOf({ ...paired, fetchError: true }).text, "The server is not responding.");
  assert.equal(
    problemOf({ ...paired, reading: { state: "not_running" } }).text,
    "PowerPoint is not open.",
  );
  assert.equal(
    problemOf({ ...paired, status: status({ notice: "This lecture is a PDF." }) }).text,
    "This lecture is a PDF.",
  );
  assert.equal(problemOf({ ...paired, status: status({ status: "ended" }) }).action, "Connect");
  const running = status({ open: { prompt: "Q", responseCount: 0, openedAt: "" } });
  assert.equal(problemOf({ ...paired, status: running, reading: { state: "not_running" } }).show, false);
});

test("Start stays available when PowerPoint is closed and a notice blocks it", () => {
  assert.equal(stripOf(status({ notice: "Use the dashboard." }), idleCtx).action.disabled, true);
  assert.equal(stripOf(status({ status: "ended" }), idleCtx).action.disabled, true);
  assert.equal(stripOf(status(), idleCtx).action.disabled, false);
});

test("present another way opens the studio route for this class", () => {
  assert.equal(studioUrl("http://localhost:3000/", "sess-1"), "http://localhost:3000/studio/sess-1");
});
