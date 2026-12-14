import { wordCount } from "../history/history";
import { canonicalId } from "../noteIds";
import type { WorkspaceNode } from "../types";

/**
 * Time capsules, the pure part: what a capsule is, the rules for sealing and opening one, and how two copies of the
 * list (from two devices) are combined. No browser code here, so it can be tested on its own.
 *
 * A sealed note stays where it is, but the app treats it as locked: it can't be read, edited, moved or deleted until
 * its opening date, and its real name and text are hidden. The capsule keeps its own copy of the text as it was.
 * Once opened, the note is normal again and the capsule becomes an archived record of the past.
 */

export interface Reflection { text: string; t: number }

export interface Capsule {
  /** `${noteKey}-${sealedAt}`. Never reused. */
  id: string;
  /** The note it belongs to (the id that stays the same on every device). */
  noteKey: string;
  /** The note's real name. Hidden until the capsule opens. */
  noteName: string;
  /** What the sidebar and the lock screen show while it is sealed. */
  title: string;
  /** A teaser on the lock screen. Optional. */
  description: string;
  /** A message to your future self, shown first when you open it. Optional. */
  message: string;
  /** The note as it was when sealed (without the hidden settings line). Cleared if the archive entry is removed. */
  html: string;
  words: number;
  sealedAt: number;
  /** The day it can be opened, as "2027-12-14" (your own local date). */
  openOn: string;
  /** When you opened it. Missing while it is still sealed. */
  openedAt?: number;
  /** Your answer to "What would you say to the person who wrote this?", kept apart from the snapshot. */
  reflection?: Reflection;
  /** Removed from the archive. Only an opened capsule can be removed. */
  gone?: boolean;
}

export interface Capsules { v: 1; items: Record<string, Capsule> }

export const LIMITS = { title: 80, description: 400, message: 5000, reflection: 10000, html: 1_200_000, items: 300, total: 3_200_000 };
export const DEFAULT_TITLE = "Time capsule";
export const PROMPT = "What would you say to the person who wrote this?";

export const emptyCapsules = (): Capsules => ({ v: 1, items: {} });

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const str = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);

// ---------- dates (local days, as "YYYY-MM-DD") ----------

export function dayKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const dayNumber = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};

export function isRealDay(key: string): boolean {
  if (!DAY_RE.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 1970 && y <= 2200;
}

/** Whole days from one day to another (negative when it is in the past). */
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);

export const PRESETS = [
  { id: "week", label: "1 week" },
  { id: "month", label: "1 month" },
  { id: "6months", label: "6 months" },
  { id: "year", label: "1 year" },
  { id: "5years", label: "5 years" },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];

/** The day a preset lands on, counted from today. A month that is too short for the date ends on its last day. */
export function presetDay(id: PresetId, today: Date): string {
  if (id === "week") return dayKeyOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));
  const months = id === "month" ? 1 : id === "6months" ? 6 : id === "year" ? 12 : 60;
  const target = today.getMonth() + months;
  const lastDay = new Date(today.getFullYear(), target + 1, 0).getDate();
  return dayKeyOf(new Date(today.getFullYear(), target, Math.min(today.getDate(), lastDay)));
}

/** A date is allowed when it is a real day after today. */
export const isFutureDay = (openOn: string, todayKey: string): boolean => isRealDay(openOn) && openOn > todayKey;

/** Whether the opening day has come (the day itself counts, and so does any later day). */
export const canOpen = (c: Capsule, todayKey: string): boolean => !c.openedAt && todayKey >= c.openOn;

export const daysLeft = (c: Capsule, todayKey: string): number => Math.max(0, daysBetween(todayKey, c.openOn));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "14 Dec 2027". */
export function formatDay(key: string): string {
  if (!isRealDay(key)) return key;
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "in 12 days", "tomorrow", "today". */
export function countdownText(c: Capsule, todayKey: string): string {
  const n = daysLeft(c, todayKey);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n < 60 ? `in ${n} days` : n < 730 ? `in ${Math.round(n / 30.4)} months` : `in ${(n / 365).toFixed(1).replace(/\.0$/, "")} years`;
}

// ---------- reading the list ----------

/** Capsules that are still sealed. */
export const sealedCapsules = (s: Capsules): Capsule[] =>
  Object.values(s.items).filter((c) => !c.openedAt && !c.gone).sort((a, b) => a.openOn.localeCompare(b.openOn) || a.sealedAt - b.sealedAt);

/** Opened capsules that are kept in the archive, newest first. */
export const archivedCapsules = (s: Capsules): Capsule[] =>
  Object.values(s.items).filter((c) => c.openedAt && !c.gone).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));

/** The capsule that currently locks this note, if any. If two devices sealed it at once, the earlier one counts. */
export function activeFor(s: Capsules, noteKey: string): Capsule | null {
  let best: Capsule | null = null;
  for (const c of Object.values(s.items)) {
    if (c.noteKey === noteKey && !c.openedAt && !c.gone && (!best || c.sealedAt < best.sealedAt)) best = c;
  }
  return best;
}

export function lockedKeys(s: Capsules): Set<string> {
  const out = new Set<string>();
  for (const c of Object.values(s.items)) if (!c.openedAt && !c.gone) out.add(c.noteKey);
  return out;
}

export const isLockedNode = (n: WorkspaceNode, s: Capsules): boolean => n.kind === "doc" && activeFor(s, canonicalId(n)) !== null;

/** Capsules whose day has come and that are waiting for you to open them. */
export const readyCapsules = (s: Capsules, todayKey: string): Capsule[] => sealedCapsules(s).filter((c) => canOpen(c, todayKey));

// ---------- hiding sealed notes from the rest of the app ----------

/**
 * The notes as the rest of the app should see them: a sealed note shows its capsule title instead of its name and has no
 * text at all, so it can't turn up in search, previews, links, counts or anywhere else. `sealedUntil` marks it.
 */
export function hideSealed(nodes: WorkspaceNode[], s: Capsules): WorkspaceNode[] {
  if (!sealedCapsules(s).length) return nodes;
  return nodes.map((n) => {
    if (n.kind !== "doc") return n;
    const c = activeFor(s, canonicalId(n));
    return c ? { ...n, name: c.title || DEFAULT_TITLE, content: "", favorite: false, pinned: false, sealedUntil: c.openOn } : n;
  });
}

// ---------- changing the list ----------

export interface SealInput {
  noteKey: string;
  noteName: string;
  /** The note's text at this moment. */
  html: string;
  title: string;
  description: string;
  message: string;
  openOn: string;
}

export type SealResult = { ok: true; capsules: Capsules; capsule: Capsule } | { ok: false; reason: "already" | "date" | "empty" | "toolarge" | "full" };

/** Whether any text or picture is there to seal. */
const hasContent = (html: string): boolean => wordCount(html) > 0 || /<(?:img|figure)\b/i.test(html);

/**
 * Seals a note. This is where the rules are enforced (not only in the buttons): a note that already has a capsule
 * can't get another, the day must be after today, and an empty note can't be sealed.
 */
export function seal(s: Capsules, input: SealInput, now: number, todayKey: string): SealResult {
  if (activeFor(s, input.noteKey)) return { ok: false, reason: "already" };
  if (!isFutureDay(input.openOn, todayKey)) return { ok: false, reason: "date" };
  const html = input.html;
  if (!hasContent(html)) return { ok: false, reason: "empty" };
  if (html.length > LIMITS.html) return { ok: false, reason: "toolarge" };
  if (Object.keys(s.items).length >= LIMITS.items) return { ok: false, reason: "full" };
  let sealedAt = now;
  while (s.items[`${input.noteKey}-${sealedAt}`]) sealedAt++;
  const capsule: Capsule = {
    id: `${input.noteKey}-${sealedAt}`,
    noteKey: input.noteKey,
    noteName: input.noteName.slice(0, 200),
    title: input.title.trim().slice(0, LIMITS.title) || DEFAULT_TITLE,
    description: input.description.trim().slice(0, LIMITS.description),
    message: input.message.trim().slice(0, LIMITS.message),
    html,
    words: wordCount(html),
    sealedAt,
    openOn: input.openOn,
  };
  return { ok: true, capsules: { ...s, items: { ...s.items, [capsule.id]: capsule } }, capsule };
}

/** Opens a capsule once its day has come. Returns the same list when it is too early or already open. */
export function openCapsule(s: Capsules, id: string, now: number, todayKey: string): Capsules {
  const c = s.items[id];
  if (!c || !canOpen(c, todayKey) || c.gone) return s;
  return { ...s, items: { ...s.items, [id]: { ...c, openedAt: now } } };
}

/** Saves (or replaces) your reflection on an opened capsule. An empty text removes it. */
export function setReflection(s: Capsules, id: string, text: string, now: number): Capsules {
  const c = s.items[id];
  if (!c || !c.openedAt || c.gone) return s;
  const clean = text.trim().slice(0, LIMITS.reflection);
  if (!clean && !c.reflection) return s;
  if (clean && c.reflection?.text === clean) return s;
  const next: Capsule = { ...c };
  if (clean) next.reflection = { text: clean, t: Math.max(now, (c.reflection?.t ?? 0) + 1) };
  else next.reflection = { text: "", t: Math.max(now, (c.reflection?.t ?? 0) + 1) };
  return { ...s, items: { ...s.items, [id]: next } };
}

/** Takes an opened capsule out of the archive. A sealed one can never be removed. */
export function removeArchived(s: Capsules, id: string): Capsules {
  const c = s.items[id];
  if (!c || !c.openedAt || c.gone) return s;
  return { ...s, items: { ...s.items, [id]: { ...c, html: "", message: "", description: "", reflection: undefined, gone: true } } };
}

/** The text of a reflection that should be shown (a cleared one counts as none). */
export const reflectionText = (c: Capsule): string => c.reflection?.text ?? "";

// ---------- cleaning and combining ----------

function cleanCapsule(id: string, raw: unknown): Capsule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const noteKey = str(r.noteKey, 120);
  const day = typeof r.openOn === "string" && isRealDay(r.openOn) ? r.openOn : null;
  if (!ID_RE.test(id) || !noteKey || !ID_RE.test(noteKey) || !day || !finite(r.sealedAt)) return null;
  const gone = r.gone === true && finite(r.openedAt); // a sealed capsule can't be marked removed
  const html = gone ? "" : str(r.html, LIMITS.html);
  if (html === null) return null;
  const c: Capsule = {
    id,
    noteKey,
    noteName: str(r.noteName, 200) ?? "",
    title: (str(r.title, LIMITS.title) ?? "").trim() || DEFAULT_TITLE,
    description: gone ? "" : (str(r.description, LIMITS.description) ?? ""),
    message: gone ? "" : (str(r.message, LIMITS.message) ?? ""),
    html,
    words: finite(r.words) ? Math.floor(r.words) : 0,
    sealedAt: r.sealedAt,
    openOn: day,
  };
  if (finite(r.openedAt)) c.openedAt = r.openedAt;
  const ref = r.reflection as Record<string, unknown> | undefined;
  if (!gone && ref && typeof ref === "object" && finite(ref.t) && typeof ref.text === "string" && c.openedAt) {
    c.reflection = { text: ref.text.slice(0, LIMITS.reflection), t: ref.t };
  }
  if (gone) c.gone = true;
  return c;
}

/** Turns anything read from storage or from the server into a safe list. */
export function sanitizeCapsules(input: unknown): Capsules {
  const out = emptyCapsules();
  const items = input && typeof input === "object" ? (input as { items?: unknown }).items : null;
  if (!items || typeof items !== "object") return out;
  let total = 0;
  for (const [id, raw] of Object.entries(items as Record<string, unknown>)) {
    if (Object.keys(out.items).length >= LIMITS.items) break;
    const c = cleanCapsule(id, raw);
    if (!c) continue;
    total += c.html.length;
    if (total > LIMITS.total) break;
    out.items[id] = c;
  }
  return out;
}

/**
 * Combines two copies. A capsule never goes back to sealed once opened on any device, the earlier opening time
 * stands, the newer reflection wins, and a removal sticks (but only for opened capsules).
 */
export function mergeCapsules(a: Capsules, b: Capsules): Capsules {
  const out = emptyCapsules();
  for (const id of new Set([...Object.keys(a.items), ...Object.keys(b.items)])) {
    const x = a.items[id];
    const y = b.items[id];
    if (!x || !y) { out.items[id] = { ...(x ?? y) }; continue; }
    const base: Capsule = x.html.length >= y.html.length ? { ...x } : { ...y };
    const opened = [x.openedAt, y.openedAt].filter((t): t is number => t !== undefined);
    if (opened.length) base.openedAt = Math.min(...opened); else delete base.openedAt;
    const refs = [x.reflection, y.reflection].filter((r): r is Reflection => !!r);
    if (refs.length) base.reflection = refs.reduce((p, q) => (q.t > p.t ? q : p)); else delete base.reflection;
    if ((x.gone || y.gone) && base.openedAt) {
      base.gone = true; base.html = ""; base.message = ""; base.description = ""; delete base.reflection;
    } else delete base.gone;
    out.items[id] = base;
  }
  return out;
}

const normal = (s: Capsules) => JSON.stringify(Object.entries(s.items).sort(([p], [q]) => (p < q ? -1 : 1)));
export const sameCapsules = (a: Capsules, b: Capsules): boolean => normal(a) === normal(b);
