// @ts-check
import { MAX_HEIGHT, STRIP, WIDTH } from "./view.js";

/** Puts the window back where it was left, and remembers where it is moved to. */
export async function rememberPosition(tauri, positionKey) {
  try {
    const win = tauri.window.getCurrentWindow();
    const saved = JSON.parse(localStorage.getItem(positionKey) ?? "null");
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
      await win.setPosition(new tauri.dpi.PhysicalPosition(saved.x, saved.y));
    }
    await win.onMoved((/** @type {{ payload: { x: number, y: number } }} */ event) => {
      const { x, y } = event.payload;
      localStorage.setItem(positionKey, JSON.stringify({ x, y }));
    });
  } catch {
    // The window just opens where the system puts it.
  }
}

/** @param {any} tauri @param {{ collapsed: boolean, lastSize: string }} view */
export async function fit(tauri, view) {
  const width = view.collapsed ? STRIP : WIDTH;
  const height = view.collapsed ? STRIP : Math.min(document.body.offsetHeight, MAX_HEIGHT);
  const size = `${width}x${height}`;
  if (size === view.lastSize) return;
  view.lastSize = size;
  try {
    await tauri.window.getCurrentWindow().setSize(new tauri.dpi.LogicalSize(width, height));
  } catch {
    // The window keeps its size and the page scrolls.
  }
}
