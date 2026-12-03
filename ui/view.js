// @ts-check
/**
 * Pure view of GET /api/toolbar/session (ClassyAI toolbar v2).
 * No DOM here, so the three states can be tested without a window.
 */

export const RESULTS_MS = 15_000;
export const OPEN_POLL_MS = 2_000;
export const WIDTH = 780;
export const STRIP = 76;
export const MAX_HEIGHT = 520;
export const DEFAULT_SERVER = "http://localhost:3000";

/** @type {[string, string][]} */
export const REACTION_KINDS = [
  ["got_it", "Got it"],
  ["lost", "Lost"],
  ["slow_down", "Slow down"],
  ["example", "Example"],
];

/** Class countdown. This is session.timerEndsAt, not extra time on the question. */
export const TIMER_PRESETS = [
  { label: "30 seconds", body: { timerSeconds: 30 } },
  { label: "1 minute", body: { timerSeconds: 60 } },
  { label: "2 minutes", body: { timerSeconds: 120 } },
  { label: "5 minutes", body: { timerSeconds: 300 } },
  { label: "Timer off", body: { timerSeconds: null } },
];

/** @param {number} ms */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * @param {{ closesAt?: string | null, openedAt?: string } | null | undefined} open
 * @param {number} now
 */
export function questionClock(open, now) {
  if (!open?.openedAt) return "";
  if (open.closesAt) return `${formatClock(new Date(open.closesAt).getTime() - now)} left`;
  return formatClock(now - new Date(open.openedAt).getTime());
}

/** @param {string | null | undefined} timerEndsAt @param {number} now */
export function classTimerLeft(timerEndsAt, now) {
  if (!timerEndsAt) return "";
  const left = new Date(timerEndsAt).getTime() - now;
  if (!Number.isFinite(left) || left <= 0) return "";
  return `${formatClock(left)} left`;
}

/**
 * @param {any} status
 * @param {{ now: number, resultsUntil: number }} ctx
 */
export function phaseOf(status, ctx) {
  if (!status) return "offline";
  if (status.status === "ended") return "ended";
  if (status.open) return "running";
  if (status.result && ctx.now < ctx.resultsUntil) return "after";
  return "idle";
}

/** @param {any} previous @param {any} next @param {number} now */
export function resultsUntilAfter(previous, next, now) {
  if (previous?.open && next && !next.open && next.result) return now + RESULTS_MS;
  return 0;
}

/** @param {any} status @param {string} previous */
export function rememberPrompt(status, previous) {
  if (status?.open?.prompt) return String(status.open.prompt);
  return previous;
}

/** @param {any} question */
export function questionText(question) {
  const prompt = question?.prompt ? String(question.prompt) : "Question";
  return question?.slideLabel ? `${question.slideLabel} · ${prompt}` : prompt;
}

/**
 * @param {any} status
 * @param {{ id: string, prompt: string, slideLabel?: string }[]} [slideQuestions]
 */
export function questionsForMenu(status, slideQuestions = []) {
  const lecture = Array.isArray(status?.questions) ? status.questions : [];
  const slide = Array.isArray(slideQuestions) ? slideQuestions : [];
  const slideIds = new Set(slide.map((question) => question.id));
  const rest = lecture.filter((question) => !slideIds.has(question.id));
  /** @type {{ heading: string, questions: any[] }[]} */
  const groups = [];
  if (slide.length > 0) groups.push({ heading: "On this slide", questions: slide });
  groups.push({ heading: "Other questions", questions: rest });
  return groups;
}

/** @param {any} status */
export function rosterOf(status) {
  if (!status?.open) return { kind: "idle", chips: [], text: "Nobody is answering yet." };
  if (!Array.isArray(status.roster)) {
    return { kind: "counts", chips: [], text: "Counts only for this question." };
  }
  return {
    kind: "chips",
    text: "",
    chips: status.roster.map((entry) => ({
      code: String(entry.code),
      answered: Boolean(entry.answered),
      text: entry.inRoom ? String(entry.code) : `${entry.code} away`,
    })),
  };
}

/** @param {any} status */
export function reactionsOf(status) {
  const counts = status?.reactions?.counts;
  if (!counts) return { show: false, items: [], spike: null, target: "" };
  return {
    show: true,
    items: REACTION_KINDS.map(([kind, label]) => ({
      kind,
      label,
      count: Number(counts[kind] ?? 0),
    })),
    spike: status.reactions.spike
      ? { text: String(status.reactions.spike.text), kind: String(status.reactions.spike.kind) }
      : null,
    target: status.reactions.lastTarget?.label ? String(status.reactions.lastTarget.label) : "",
  };
}

/**
 * @param {any} status
 * @param {{ now: number, resultsUntil: number, closedPrompt?: string }} ctx
 */
export function resultsOf(status, ctx) {
  const show = Boolean(status?.result) && ctx.now < ctx.resultsUntil;
  if (!show || !status.result) {
    return { show: false, headline: "", review: false, prompt: "", bars: [], confidence: [] };
  }
  const percent = status.result.percentCorrect;
  const bars = Array.isArray(status.bars) ? status.bars : [];
  const confidence = Array.isArray(status.confidence) ? status.confidence : [];
  return {
    show: true,
    headline: percent === null || percent === undefined ? "Ungraded" : `${percent}% correct`,
    review: Boolean(status.result.needsReview),
    prompt: ctx.closedPrompt || "",
    bars: bars.map((bar) => ({
      label: String(bar.label),
      count: Number(bar.count),
      percent: Number(bar.percent),
      correct: Boolean(bar.correct),
      width: Math.max(0, Math.min(100, Number(bar.percent) || 0)),
    })),
    confidence: confidence.map((row) => `${row.label}: ${row.right} right, ${row.wrong} wrong`),
  };
}

/** @param {any} status @param {string} phase */
function actionOf(status, phase) {
  if (phase === "running") {
    return { label: "Stop", disabled: status.status !== "live", hidden: false };
  }
  return {
    label: phase === "after" ? "Start next" : "Start",
    disabled: status.status !== "live" || Boolean(status.notice),
    hidden: false,
  };
}

/**
 * @param {any} status
 * @param {{ now: number, resultsUntil: number, closedPrompt?: string }} ctx
 */
export function stripOf(status, ctx) {
  const phase = phaseOf(status, ctx);
  const joined = Number(status?.participantCount ?? 0);
  const open = status?.open;
  let prompt = "No question yet";
  let next = "";
  let meta = "";
  if (phase === "running" && open) {
    prompt = open.prompt || status.prompt || prompt;
    const clock = questionClock(open, ctx.now);
    const answered = Number(open.responseCount ?? 0);
    meta = clock
      ? `${clock} · ${answered} of ${joined} answered`
      : `${answered} of ${joined} answered`;
  } else if (phase === "after") {
    prompt = ctx.closedPrompt || "Results";
    next = status.prompt ? `Next: ${status.prompt}` : "";
    meta = resultsOf(status, ctx).headline;
  } else if (phase === "ended") {
    prompt = "This class has ended";
  } else {
    prompt = status.prompt || prompt;
    next = status.nextPrompt ? `Next: ${status.nextPrompt}` : "";
    meta = `${joined} joined`;
  }
  const answered = Number(open?.responseCount ?? 0);
  const meter = phase === "running" && joined > 0 ? Math.round((100 * answered) / joined) : null;
  return {
    phase,
    prompt,
    next,
    meta,
    joinCode: status.joinCode ? String(status.joinCode) : "",
    live: status.status === "live",
    action: actionOf(status, phase),
    meter,
  };
}

/**
 * @param {any} status
 * @param {{ endArmed: boolean, now: number }} menu
 * @param {any[]} [slideQuestions]
 */
export function menuOf(status, menu, slideQuestions = []) {
  const ask = Boolean(status?.askConfidence);
  const reactions = Boolean(status?.allowReactions);
  const anonymous = Boolean(status?.anonymous);
  return {
    title: status?.title ? String(status.title) : "",
    timerNote: "Class timer",
    timerLeft: classTimerLeft(status?.timerEndsAt, menu.now),
    timers: TIMER_PRESETS,
    confidence: {
      label: ask ? "Confidence is on" : "Ask for confidence",
      body: { askConfidence: !ask },
    },
    reactions: {
      label: reactions ? "Reactions are on" : "Reactions are off",
      body: { allowReactions: !reactions },
    },
    anonymous: {
      label: anonymous ? "Next question will not count" : "Don't count the next question",
      body: { anonymous: !anonymous },
    },
    endLabel: menu.endArmed ? "End class now" : "End class",
    endBody: { end: true },
    clearSpike: { clearReactionSpike: true },
    showOnScreen: { showLiveBars: true },
    groups: questionsForMenu(status, slideQuestions),
  };
}

/**
 * @param {{ paired: boolean, status: any, reading: { state?: string } | null, fetchError: boolean }} input
 */
export function problemOf(input) {
  const none = { show: false, text: "", action: "" };
  if (!input.paired) return none;
  if (input.fetchError) {
    return { show: true, text: "The server is not responding.", action: "Try again" };
  }
  if (input.status?.status === "ended") {
    return { show: true, text: "This class has ended.", action: "Connect" };
  }
  if (input.status?.notice) {
    return { show: true, text: String(input.status.notice), action: "Present another way" };
  }
  if (input.status?.status === "live" && !input.status.open) {
    const state = input.reading?.state;
    if (state === "not_running") {
      return { show: true, text: "PowerPoint is not open.", action: "Pick a question" };
    }
    if (state === "no_slideshow") {
      return { show: true, text: "Start the slideshow, or pick a question.", action: "Pick a question" };
    }
    if (state === "not_responding") {
      return {
        show: true,
        text: "PowerPoint is not answering. Close any open dialog in PowerPoint.",
        action: "Try again",
      };
    }
    if (state === "unsupported") {
      return { show: true, text: "This computer cannot read PowerPoint.", action: "Pick a question" };
    }
  }
  return none;
}

/** @param {string} server @param {string} sessionId */
export function studioUrl(server, sessionId) {
  return `${server.replace(/\/$/, "")}/studio/${sessionId}`;
}

/**
 * @param {{
 *   status: any,
 *   view: { paired: boolean, busy: boolean, collapsed: boolean, menuOpen: boolean, rosterOpen: boolean, endArmed: boolean, resultsUntil: number, closedPrompt: string },
 *   now: number,
 *   fetchError: boolean,
 *   reading: { state?: string } | null,
 *   slideQuestions?: any[],
 *   message?: string,
 * }} input
 */
export function present(input) {
  const ctx = {
    now: input.now,
    resultsUntil: input.view.resultsUntil,
    closedPrompt: input.view.closedPrompt,
  };
  const strip = input.status
    ? stripOf(input.status, ctx)
    : {
        phase: "offline",
        prompt: input.view.paired ? "Connecting" : "Not connected",
        next: "",
        meta: "",
        joinCode: "",
        live: false,
        action: { label: "Start", disabled: true, hidden: false },
        meter: null,
      };
  strip.action.hidden = !input.view.paired;
  if (input.view.busy) strip.action.disabled = true;
  return {
    phase: strip.phase,
    running: strip.phase === "running",
    collapsed: input.view.collapsed,
    markLabel: input.view.collapsed ? "Open the toolbar" : "Collapse the toolbar",
    strip,
    reactions: reactionsOf(input.status),
    results: input.status
      ? resultsOf(input.status, ctx)
      : { show: false, headline: "", review: false, prompt: "", bars: [], confidence: [] },
    roster: input.status ? rosterOf(input.status) : { kind: "idle", chips: [], text: "" },
    rosterOpen: input.view.rosterOpen,
    menuOpen: Boolean(input.view.paired && input.view.menuOpen),
    menu: menuOf(
      input.status,
      { endArmed: input.view.endArmed, now: input.now },
      input.slideQuestions ?? [],
    ),
    problem: problemOf({
      paired: input.view.paired,
      status: input.status,
      reading: input.reading,
      fetchError: input.fetchError,
    }),
    pairHidden: input.view.paired,
    message: input.message || "",
  };
}

/** @param {string} serverNow @param {number} localNow */
export function clockOffset(serverNow, localNow) {
  const stamp = Date.parse(serverNow);
  return Number.isFinite(stamp) ? stamp - localNow : 0;
}
