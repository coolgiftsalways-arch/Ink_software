import { lazy, type ComponentType } from "react";

type File = () => Promise<object>;
const soon = new Set<File>();

/* A page whose code loads when somebody opens it. `isSoon`: also shortly after
   the first page of the dashboard, so that a tap on the menu shows it at once. */
export function page<Props = object>(file: File, name = "default", isSoon = false) {
  if (isSoon) soon.add(file);
  return lazy(async () => ({ default: ((await file()) as Record<string, ComponentType<Props>>)[name]! }));
}

let isQuiet = false; // While nobody waits for the file

export async function loadSoon() {
  isQuiet = true;
  for (const file of soon) {
    await file().catch(() => {}); // It is tried again when somebody opens the page
  }
  isQuiet = false;
}

/* After an update of the site its old files are gone. A phone that still has the
   old page open gets the new one, instead of an empty screen. */
export function reloadAfterUpdate() {
  window.addEventListener("vite:preloadError", () => {
    if (isQuiet) return;
    const now = Date.now();
    try {
      if (now - Number(sessionStorage.getItem("ink-reloaded")) < 20_000) return; // It didn't help
      sessionStorage.setItem("ink-reloaded", String(now));
    } catch {
      return; // It could go on for ever
    }
    location.reload();
  });
}
