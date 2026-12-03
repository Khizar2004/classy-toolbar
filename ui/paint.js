// @ts-check
/** Writes the view model into the page. Text only, no HTML from the server. */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {string} text */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** @param {HTMLElement} host @param {string} signature @param {() => void} build */
function once(host, signature, build) {
  if (host.dataset.sig === signature) return;
  host.dataset.sig = signature;
  host.replaceChildren();
  build();
}

/** @param {any} model @param {{ onQuestion: (id: string) => void }} hooks */
export function paint(model, hooks) {
  document.body.classList.toggle("collapsed", model.collapsed);
  document.body.classList.toggle("running", model.running);

  $("mark").setAttribute("aria-label", model.markLabel);
  $("pair-form").hidden = model.pairHidden;
  $("more").hidden = !model.pairHidden;
  $("more").setAttribute("aria-expanded", String(model.menuOpen));
  $("menu").hidden = !model.menuOpen;

  const strip = model.strip;
  $("join").textContent = strip.joinCode;
  $("dot").hidden = !strip.live;
  $("prompt").textContent = strip.prompt;
  $("next").textContent = strip.next;
  $("meta").textContent = strip.meta;
  const action = /** @type {HTMLButtonElement} */ ($("action"));
  action.hidden = strip.action.hidden;
  action.textContent = strip.action.label;
  action.disabled = strip.action.disabled;
  action.className = model.running ? "stop" : "go";

  const meter = /** @type {SVGRectElement | null} */ (document.querySelector("#meter-fill"));
  const meterHost = $("meter");
  if (meter) {
    meterHost.hidden = strip.meter === null;
    meter.setAttribute("width", String(strip.meter ?? 0));
  }

  paintReactions(model.reactions);
  paintResults(model.results);
  paintMenu(model, hooks);
  paintRoster(model);
  paintProblem(model.problem);

  const message = $("message");
  message.hidden = !model.message;
  message.textContent = model.message;
}

/** @param {any} reactions */
function paintReactions(reactions) {
  const host = $("reactions");
  host.hidden = !reactions.show;
  host.classList.toggle("spike", Boolean(reactions.spike));
  const signature = JSON.stringify(reactions);
  once(host, signature, () => {
    if (!reactions.show) return;
    if (reactions.spike) {
      host.append(el("span", "spike-text", reactions.spike.text));
      const clear = document.createElement("button");
      clear.type = "button";
      clear.id = "clear-spike";
      clear.className = "ghost";
      clear.textContent = "Clear";
      host.append(clear);
    }
    if (reactions.target) host.append(el("span", "target", reactions.target));
    for (const item of reactions.items) {
      const chip = el("span", "reaction", `${item.label} ${item.count}`);
      chip.setAttribute("aria-label", `${item.label}: ${item.count}`);
      host.append(chip);
    }
  });
}

/** @param {any} results */
function paintResults(results) {
  const section = $("results");
  section.hidden = !results.show;
  if (!results.show) return;
  $("result-prompt").textContent = results.prompt;
  $("result-headline").textContent = results.review
    ? `${results.headline} · Needs review`
    : results.headline;
  const list = $("result-bars");
  list.replaceChildren();
  for (const bar of results.bars) {
    const item = document.createElement("li");
    item.append(el("span", "bar-label", bar.label));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 8");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "8");
    svg.setAttribute("aria-hidden", "true");
    const track = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    track.setAttribute("class", "track");
    track.setAttribute("width", "100");
    track.setAttribute("height", "8");
    const fill = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    fill.setAttribute("class", bar.correct ? "fill correct" : "fill");
    fill.setAttribute("width", String(bar.width));
    fill.setAttribute("height", "8");
    svg.append(track, fill);
    item.append(svg);
    item.append(el("span", "bar-num", `${bar.count} · ${bar.percent}%`));
    if (bar.correct) item.append(el("span", "correct-tag", "Correct"));
    list.append(item);
  }
  const confidence = $("result-confidence");
  confidence.replaceChildren();
  for (const line of results.confidence) confidence.append(el("span", "confidence", line));
}

/** @param {any} model @param {{ onQuestion: (id: string) => void }} hooks */
function paintMenu(model, hooks) {
  const menu = model.menu;
  $("session-title").textContent = menu.title;
  $("timer-note").textContent = menu.timerNote;
  $("timer-left").textContent = menu.timerLeft ? `Timer ${menu.timerLeft}` : "";
  $("confidence").textContent = menu.confidence.label;
  $("reactions-toggle").textContent = menu.reactions.label;
  $("anonymous").textContent = menu.anonymous.label;
  $("end").textContent = menu.endLabel;
  const host = $("question-groups");
  const signature = JSON.stringify(menu.groups);
  once(host, signature, () => {
    let any = false;
    for (const group of menu.groups) {
      if (group.questions.length === 0) continue;
      any = true;
      host.append(el("p", "meta", group.heading));
      const list = document.createElement("ul");
      for (const question of group.questions) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = question.slideLabel
          ? `${question.slideLabel} · ${question.prompt}`
          : question.prompt;
        button.addEventListener("click", () => hooks.onQuestion(question.id));
        const item = document.createElement("li");
        item.append(button);
        list.append(item);
      }
      host.append(list);
    }
    if (!any) host.append(el("p", "muted", "No other questions."));
  });
}

/** @param {any} model */
function paintRoster(model) {
  const section = $("roster");
  section.hidden = !model.menuOpen || !model.rosterOpen;
  if (section.hidden) return;
  const roster = model.roster;
  const signature = JSON.stringify(roster);
  once(section, signature, () => {
    if (roster.kind !== "chips") {
      section.append(el("p", "muted", roster.text));
      return;
    }
    if (roster.chips.length === 0) {
      section.append(el("p", "muted", "Nobody has joined."));
      return;
    }
    for (const chip of roster.chips) {
      section.append(el("span", chip.answered ? "chip on" : "chip", chip.text));
    }
  });
}

/** @param {{ show: boolean, text: string, action: string }} problem */
function paintProblem(problem) {
  $("problem").hidden = !problem.show;
  $("problem-text").textContent = problem.text;
  $("problem-action").textContent = problem.action || "Try again";
}
