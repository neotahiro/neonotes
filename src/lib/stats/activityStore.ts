import { addWords, emptyLog, parseLog, type ActivityLog } from "./activity";

export const ACTIVITY_KEY = "noenotes-activity";

let log: ActivityLog | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function load(): ActivityLog {
  if (log) return log;
  try { log = parseLog(localStorage.getItem(ACTIVITY_KEY)); } catch { log = emptyLog(); }
  return log;
}

function save() {
  timer = undefined;
  try { localStorage.setItem(ACTIVITY_KEY, JSON.stringify(load())); } catch { /* private mode: the record just isn't kept */ }
}

/** Notes that `words` more words were written now. Saved a moment later, and when the page is closed. */
export function recordWords(words: number): void {
  const next = addWords(load(), words, new Date());
  if (next === log) return;
  log = next;
  if (timer === undefined) {
    timer = setTimeout(save, 2000);
    if (typeof window !== "undefined") window.addEventListener("pagehide", save, { once: true });
  }
}
