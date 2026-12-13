/**
 * A quiet record of how many words are written each day, kept on this device. Nothing is shown from it yet: it
 * exists so that a writing calendar and goals can be built later with real history.
 * Pure code; the storage part is in activityStore.ts.
 */

export interface ActivityLog {
  /** "2026-12-13" (the writer's own local date) to the number of words added that day. */
  days: Record<string, number>;
}

/** One typing update that adds more than this many words at once is a paste or an import, not writing. */
export const MAX_STEP = 400;
const KEEP_DAYS = 800;

export const emptyLog = (): ActivityLog => ({ days: {} });

/** The writer's local date as "YYYY-MM-DD". */
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

/** How many words count as written when a note goes from `before` to `after` words. Deleting writes nothing. */
export function wordsWritten(before: number, after: number): number {
  const delta = after - before;
  return delta > 0 && delta <= MAX_STEP ? delta : 0;
}

/** The log with `words` added to the day of `now`. Old days are dropped. Returns the same log object when nothing changes. */
export function addWords(log: ActivityLog, words: number, now: Date): ActivityLog {
  if (!(words > 0)) return log;
  const key = dayKey(now);
  const days = { ...log.days, [key]: (log.days[key] ?? 0) + words };
  const keys = Object.keys(days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete days[k];
  return { days };
}

/** Reads a log from stored text; anything unreadable gives an empty log. */
export function parseLog(raw: string | null): ActivityLog {
  if (!raw) return emptyLog();
  try {
    const data = JSON.parse(raw) as { days?: Record<string, unknown> };
    const days: Record<string, number> = {};
    for (const [k, v] of Object.entries(data.days ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v > 0) days[k] = Math.round(v);
    }
    return { days };
  } catch {
    return emptyLog();
  }
}
