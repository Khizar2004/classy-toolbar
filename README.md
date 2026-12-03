# Classy toolbar

The downloadable PowerPoint toolbar for [Classy](https://github.com/Khizar2004/ClassyAI), a UBC classroom polling tool. This app is the strip an instructor keeps on top of a slideshow. The website creates the class and the questions. This app runs them.

It speaks the toolbar API from ClassyAI pull request 63.

## A class, from the strip

Idle shows the question Start will open, the one after it, and how many people have joined.

Running shows that question, a countdown, and "X of Y answered", with Stop. Space or Enter does the same thing when the cursor is not in a field.

After Stop, results open on their own for 15 seconds: a percent correct, a bar per option, the word Correct on the right one, and confidence beside correctness (right and wrong for Guessing, Unsure, and Sure). The button becomes Start next.

Reactions sit on the strip with a count for Got it, Lost, Slow down, and Example, including zeros. A spike (the server's `reactions.spike`) highlights that group in amber. Clear asks the server to reset the window.

More holds the rest: other questions, the class timer, confidence, reactions, the answered list (anonymous codes only), whether the next question counts, present another way, end class, and disconnect. The class timer is its own countdown. It is separate from the question clock.

The first launch asks for the toolbar code. The Classy address is filled in (localhost until you change it) and Connect is one button. After that, the address and the pairing token are saved on this computer, so opening the app on a class that is still running goes straight to Start.

## What this build does not call

Checked against the routes in ClassyAI PR 63. These stay out of the app because the server does not offer them:

- Starting a class. A class is only `live` or `ended`, and it is created on the website. Pairing needs a one-time code for a class that already exists. There is no toolbar route that creates one. A saved connection resumes a class that is still live. A new class still starts on the website, then this app connects by itself the next time.
- Adding 30 seconds to the open question. The website does that for a signed-in instructor. `POST /api/toolbar/controls` with `timerSeconds` starts a separate class countdown (`timerEndsAt`). The menu timer uses that field. It does not move the question's close time.
- Limiting "other questions" to the current slide from the session payload. `questions` on `GET /api/toolbar/session` is `{ id, prompt }` for the whole lecture, with the slide labels removed. When Start cannot pick (`choose` or `no_question` from `POST /api/toolbar/push-by-slide`), that response does include the slide, and the menu shows those under "On this slide".
- Bars for every question type. `bars` is filled for multiple choice and numeric only. Other types still get the percent, and confidence when it was asked.
- The closed question's text. After Stop, `prompt` is the next question, not the one that just closed. The strip remembers the prompt it was showing.

The in-repo toolbar page in that pull request also calls a `#status` element that is not in its HTML. This app paints the prompt, the next question, and the count directly.

## Develop

```bash
npm test
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
cargo build --manifest-path src-tauri/Cargo.toml
```

`npm run build` bundles installers through Tauri. Linux cannot read PowerPoint (the slide reader returns "unsupported" and Start falls back to the question list). Windows uses PowerPoint COM, and macOS uses AppleScript. Neither path launches PowerPoint.

The pairing token is stored in the user config directory (`~/.config/classy-toolbar/pairing.json` on Linux) and removed on disconnect or when the class has ended.
