import { readSettings } from "../editor/noteSettings";
import { decodeEntities } from "../export/htmlTree";

/**
 * Version history, the pure part: what a saved version is, which old ones to forget, and how a version compares
 * with the note as it is now. No browser code here, so it can be tested on its own.
 */

export type Reason = "opened" | "auto" | "manual" | "restore";

export interface Snapshot {
  id: string;
  noteId: string;
  /** When it was saved (milliseconds). */
  t: number;
  /** The note's text as saved, without the hidden settings line. */
  html: string;
  words: number;
  reason: Reason;
  /** A name given on purpose. Named versions are never forgotten. */
  name?: string;
  /** Kept forever, like a named version. */
  keep?: boolean;
}

export const DAY = 24 * 3600 * 1000;
export const LIMITS = { recent: 30, recentDays: 2, dailyDays: 30, weeklyDays: 365, total: 150, name: 80 };

const BLOCK_END = /<\/(?:p|h[1-6]|li|tr|blockquote|pre|figcaption|div)>|<br\s*\/?>|<hr\s*\/?>/gi;

/** The note's text without the hidden settings line at its start. */
export function bodyOf(content: string): string {
  const { markerLength } = readSettings(content);
  return markerLength ? content.slice(markerLength) : content;
}

/** The note's text as a list of paragraphs (headings, list items and table cells each count as one). */
export function lines(html: string): string[] {
  return decodeEntities(bodyOf(html).replace(BLOCK_END, "\n").replace(/<[^>]*>/g, ""))
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export const wordCount = (html: string): number => {
  const t = lines(html).join(" ");
  return t ? t.split(/\s+/).length : 0;
};

/** True when there is nothing worth saving: no words and no pictures. */
export const isEmptyNote = (html: string): boolean => lines(html).length === 0 && !/<(?:img|figure)\b/i.test(html);

export interface Comparison {
  /** For each paragraph of the old version: true when the note as it is now does not have that paragraph. */
  differs: boolean[];
  /** How many paragraphs the note has now that the old version did not. */
  onlyNow: number;
}

export function compare(old: string[], now: string[]): Comparison {
  const nowSet = new Set(now);
  const oldSet = new Set(old);
  return { differs: old.map((l) => !nowSet.has(l)), onlyNow: now.filter((l) => !oldSet.has(l)).length };
}

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Ids of the versions to forget: recent ones are all kept, then one per day, then one per week. Named and kept ones stay. */
export function pruneIds(all: Snapshot[], now: number): string[] {
  const loose = all.filter((s) => !s.keep && !s.name).sort((a, b) => b.t - a.t); // newest first
  const drop: string[] = [];
  const seen = new Set<string>();
  let recent = 0;
  const kept: Snapshot[] = [];
  for (const s of loose) {
    const age = now - s.t;
    if (age > LIMITS.weeklyDays * DAY) { drop.push(s.id); continue; }
    if (age <= LIMITS.recentDays * DAY) {
      if (recent < LIMITS.recent) { recent++; kept.push(s); } else drop.push(s.id);
      continue;
    }
    const key = age <= LIMITS.dailyDays * DAY ? `d${dayKey(s.t)}` : `w${Math.floor(s.t / (7 * DAY))}`;
    if (seen.has(key)) drop.push(s.id);
    else { seen.add(key); kept.push(s); }
  }
  const room = Math.max(0, LIMITS.total - (all.length - loose.length));
  for (const s of kept.slice(room)) drop.push(s.id); // kept is newest first: the oldest go
  return drop;
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const DATE_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** "Today 14:32", "Yesterday 09:10", "3 Dec 21:05", "3 Dec 2025 21:05". */
export function whenLabel(t: number, now: number): string {
  const d = new Date(t);
  const n = new Date(now);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(n) - start(d)) / DAY);
  const time = TIME.format(d);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${(d.getFullYear() === n.getFullYear() ? DATE : DATE_YEAR).format(d)} ${time}`;
}

export const REASON_LABEL: Record<Reason, string> = {
  opened: "When you opened it",
  auto: "Saved while writing",
  manual: "Saved by you",
  restore: "Before a restore",
};
