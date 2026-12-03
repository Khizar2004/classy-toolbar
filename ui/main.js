// @ts-check
/** Classy toolbar: one strip for the question, the count, results, and reactions. */

import { paint } from "./paint.js";
import {
  DEFAULT_SERVER,
  OPEN_POLL_MS,
  RESULTS_MS,
  clockOffset,
  menuOf,
  present,
  rememberPrompt,
  resultsUntilAfter,
  studioUrl,
} from "./view.js";
import { fit, rememberPosition } from "./window.js";

const SLIDE_POLL_MS = 1500;
const SERVER_KEY = "classy.server";
const POSITION_KEY = "classy.position";

const tauri = /** @type {any} */ (window).__TAURI__;
const invoke = tauri ? tauri.core.invoke.bind(tauri.core) : null;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const serverInput = () => /** @type {HTMLInputElement} */ ($("server"));

const view = {
  paired: false,
  busy: false,
  collapsed: false,
  menuOpen: false,
  rosterOpen: false,
  endArmed: false,
  resultsUntil: 0,
  closedPrompt: "",
  lastSlide: 0,
  lastSize: "",
};

/** @type {any} */
let status = null;
/** @type {{ state: string, slide_id?: number, slide_index?: number } | null} */
let reading = null;
/** @type {any[]} */
let slideQuestions = [];
let fetchError = false;
let clockShift = 0;
let message = "";

const now = () => Date.now() + clockShift;

function render() {
  const model = present({
    status,
    view,
    now: now(),
    fetchError,
    reading,
    slideQuestions,
    message,
  });
  paint(model, { onQuestion: (id) => void startChosen(id) });
  if (tauri) void fit(tauri, view);
}

/** @param {string} text */
function say(text) {
  message = text;
  render();
}

/** @param {unknown} error */
function handleError(error) {
  const text = String(error);
  if (/Pair the toolbar again/.test(text)) {
    disconnect("Pair the toolbar again.");
    return;
  }
  if (/has ended/.test(text)) {
    disconnect("This class has ended.");
    return;
  }
  if (/Could not reach/.test(text)) fetchError = true;
  else message = text;
}

/** @param {() => Promise<void>} work */
async function guarded(work) {
  view.busy = true;
  message = "";
  try {
    await work();
  } catch (error) {
    handleError(error);
  } finally {
    view.busy = false;
    render();
  }
}

/** @param {string} reason */
function disconnect(reason) {
  void invoke?.("unpair");
  view.paired = false;
  view.menuOpen = false;
  view.rosterOpen = false;
  view.endArmed = false;
  view.resultsUntil = 0;
  status = null;
  reading = null;
  slideQuestions = [];
  fetchError = false;
  message = reason;
  render();
}

async function pollStatus() {
  if (!view.paired || !invoke) return;
  try {
    const next = await invoke("session_status");
    const opened = resultsUntilAfter(status, next, now());
    if (opened) view.resultsUntil = opened;
    view.closedPrompt = rememberPrompt(next, view.closedPrompt);
    if (next.serverNow) clockShift = clockOffset(next.serverNow, Date.now());
    status = next;
    fetchError = false;
  } catch (error) {
    handleError(error);
  }
}

async function pollSlide() {
  if (!view.paired || !invoke || status?.notice) return;
  const before = reading?.slide_id ?? 0;
  reading = await invoke("current_slide");
  const slideId = reading?.slide_id;
  if (slideId && slideId !== before && slideId !== view.lastSlide) {
    view.lastSlide = slideId;
    void invoke("toolbar_post", { path: "/api/toolbar/controls", body: { slideId } }).catch(() => {});
  }
}

/** @param {Record<string, unknown>} body */
function control(body) {
  if (!invoke) return Promise.reject(new Error("Open this from the Classy toolbar app."));
  return invoke("toolbar_post", { path: "/api/toolbar/controls", body });
}

/** @param {string} questionId */
function startChosen(questionId) {
  return guarded(async () => {
    await invoke("push_question", { questionId });
    view.resultsUntil = 0;
    view.menuOpen = false;
    slideQuestions = [];
    message = "Started";
    await pollStatus();
  });
}

/** @param {any} result */
function applyStart(result) {
  if (result.status === "pushed") {
    message = "Started";
    return;
  }
  if (result.status === "no_slide") {
    reading = result.reading;
    view.menuOpen = true;
    return;
  }
  slideQuestions = Array.isArray(result.questions) ? result.questions : [];
  view.menuOpen = true;
  message =
    result.status === "choose"
      ? "Every question on this slide was asked. Start one again?"
      : "No question is linked to this slide.";
}

function onAction() {
  return guarded(async () => {
    if (status?.open) {
      await invoke("stop_question");
      view.resultsUntil = now() + RESULTS_MS;
      message = "";
      await pollStatus();
      return;
    }
    view.resultsUntil = 0;
    if (!reading || reading.state !== "slide") {
      view.menuOpen = true;
      message = "Pick a question.";
      return;
    }
    applyStart(await invoke("push_current"));
    await pollStatus();
  });
}

function openStudio() {
  if (status?.id) window.open(studioUrl(serverInput().value, status.id), "_blank");
}

function menuBody(kind) {
  const menu = menuOf(status, { endArmed: view.endArmed, now: now() }, slideQuestions);
  if (kind === "confidence") return menu.confidence.body;
  if (kind === "reactions") return menu.reactions.body;
  return menu.anonymous.body;
}

$("pair-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!invoke) {
    say("Open this from the Classy toolbar app.");
    return;
  }
  const server = serverInput().value;
  const code = /** @type {HTMLInputElement} */ ($("code")).value;
  void guarded(async () => {
    await invoke("pair", { server, code });
    try {
      localStorage.setItem(SERVER_KEY, server);
    } catch {
      // The address is only a convenience. The app also stores it beside the token.
    }
    view.paired = true;
    message = "";
    await Promise.all([pollStatus(), pollSlide()]);
  });
});

$("action").addEventListener("click", () => void onAction());
$("mark").addEventListener("click", () => {
  view.collapsed = !view.collapsed;
  render();
});
$("more").addEventListener("click", () => {
  view.menuOpen = !view.menuOpen;
  if (!view.menuOpen) view.endArmed = false;
  render();
});
$("answered").addEventListener("click", () => {
  view.rosterOpen = !view.rosterOpen;
  render();
});
$("disconnect").addEventListener("click", () => disconnect("Disconnected."));
$("confidence").addEventListener("click", () =>
  void guarded(async () => {
    await control(menuBody("confidence"));
    await pollStatus();
  }),
);
$("reactions-toggle").addEventListener("click", () =>
  void guarded(async () => {
    await control(menuBody("reactions"));
    await pollStatus();
  }),
);
$("anonymous").addEventListener("click", () =>
  void guarded(async () => {
    await control(menuBody("anonymous"));
    await pollStatus();
  }),
);
$("show-screen").addEventListener("click", () =>
  void guarded(async () => {
    await control({ showLiveBars: true });
    message = "Showing on screen";
  }),
);
$("present-other").addEventListener("click", () => openStudio());
$("end").addEventListener("click", () => {
  if (!view.endArmed) {
    view.endArmed = true;
    render();
    return;
  }
  void guarded(async () => {
    await control({ end: true });
    disconnect("This class has ended.");
  });
});
$("clear-host").addEventListener("click", (event) => {
  const target = /** @type {HTMLElement} */ (event.target);
  if (target.id !== "clear-spike") return;
  void guarded(async () => {
    await control({ clearReactionSpike: true });
    await pollStatus();
  });
});

for (const button of document.querySelectorAll("[data-timer]")) {
  button.addEventListener("click", () => {
    const seconds = Number(button.getAttribute("data-timer"));
    void guarded(async () => {
      await control({ timerSeconds: seconds === 0 ? null : seconds });
      message = seconds === 0 ? "Timer off" : "Timer set";
    });
  });
}

$("problem-action").addEventListener("click", () => {
  const label = $("problem-action").textContent;
  if (label === "Connect") disconnect("This class has ended.");
  else if (label === "Pick a question") {
    view.menuOpen = true;
    render();
  } else if (label === "Present another way") openStudio();
  else {
    void guarded(async () => {
      await Promise.all([pollStatus(), pollSlide()]);
    });
  }
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLButtonElement
  ) {
    return;
  }
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  $("action").click();
});

function rememberedAddress() {
  try {
    return localStorage.getItem(SERVER_KEY) || DEFAULT_SERVER;
  } catch {
    return DEFAULT_SERVER;
  }
}

async function boot() {
  serverInput().value = rememberedAddress();
  if (!invoke) {
    say("Open this from the Classy toolbar app.");
    return;
  }
  try {
    const saved = await invoke("remembered_server");
    if (typeof saved === "string" && saved) serverInput().value = saved;
    view.paired = Boolean(await invoke("restore_pairing"));
  } catch {
    view.paired = false;
  }
  if (view.paired) await Promise.all([pollStatus(), pollSlide()]);
  render();
  void rememberPosition(tauri, POSITION_KEY);
}

setInterval(() => {
  void pollSlide().then(render);
}, SLIDE_POLL_MS);
setInterval(() => {
  void pollStatus().then(render);
}, OPEN_POLL_MS);
setInterval(render, 1000);
void boot();
