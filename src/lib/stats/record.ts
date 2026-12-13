import { dayKey } from "./activity";

/**
 * The writing record: words written per day, your goals, and the milestones reached.
 * It is shared between devices through a small file in the Drive folder, so it is built to merge without losing
 * anything: every device keeps its own count for each day, and the page adds the devices together.
 * Pure code (no browser), so it can be tested on its own.
 */

export interface RecordSettings {
  dailyGoal: number;
  weeklyDays: number;
  celebrate: boolean;
  /** When the settings were last changed (the newest change wins when devices disagree). */
  at: number;
}

export interface WritingRecord {
  v: 1;
  /** "2026-12-13" to { device id: words that device wrote that day }. */
  days: Record<string, Record<string, number>>;
  /** Milestone id to the day it was reached, or "earlier" for ones already reached when tracking began. */
  achieved: Record<string, string>;
  /** True once milestones that were already met at the start have been marked "earlier". */
  baselined: boolean;
  settings: RecordSettings;
}

export const EARLIER = "earlier";
export const DEFAULT_SETTINGS: RecordSettings = { dailyGoal: 300, weeklyDays: 5, celebrate: true, at: 0 };
export const GOAL_LIMITS = { dailyGoal: [10, 20000], weeklyDays: [1, 7] } as const;

export const emptyRecord = (): WritingRecord => ({ v: 1, days: {}, achieved: {}, baselined: false, settings: { ...DEFAULT_SETTINGS } });

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const KEEP_DAYS = 800;
const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Makes a safe record out of anything read from storage or Drive; unusable parts are dropped. */
export function sanitizeRecord(raw: unknown): WritingRecord {
  const out = emptyRecord();
  if (typeof raw !== "object" || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.days === "object" && r.days !== null) {
    for (const [day, perDevice] of Object.entries(r.days as Record<string, unknown>)) {
      if (!DAY_RE.test(day) || typeof perDevice !== "object" || perDevice === null) continue;
      const clean: Record<string, number> = {};
      for (const [dev, n] of Object.entries(perDevice as Record<string, unknown>)) {
        if (KEY_RE.test(dev) && typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1e7) clean[dev] = Math.round(n);
      }
      if (Object.keys(clean).length) out.days[day] = clean;
    }
  }
  if (typeof r.achieved === "object" && r.achieved !== null) {
    for (const [id, when] of Object.entries(r.achieved as Record<string, unknown>)) {
      if (/^[a-z]+-\d+$/.test(id) && typeof when === "string" && (when === EARLIER || DAY_RE.test(when))) out.achieved[id] = when;
    }
  }
  out.baselined = r.baselined === true;
  const s = r.settings as Record<string, unknown> | undefined;
  if (s && typeof s === "object") {
    out.settings = {
      dailyGoal: typeof s.dailyGoal === "number" ? clamp(s.dailyGoal, GOAL_LIMITS.dailyGoal) : DEFAULT_SETTINGS.dailyGoal,
      weeklyDays: typeof s.weeklyDays === "number" ? clamp(s.weeklyDays, GOAL_LIMITS.weeklyDays) : DEFAULT_SETTINGS.weeklyDays,
      celebrate: s.celebrate !== false,
      at: typeof s.at === "number" && Number.isFinite(s.at) ? s.at : 0,
    };
  }
  return trim(out);
}

function trim(rec: WritingRecord): WritingRecord {
  const keys = Object.keys(rec.days).sort();
  if (keys.length > KEEP_DAYS) for (const k of keys.slice(0, keys.length - KEEP_DAYS)) delete rec.days[k];
  return rec;
}

/** Combines two copies of the record. Nothing is lost: counts take the larger value per device and day, the earliest dates win. */
export function mergeRecords(a: WritingRecord, b: WritingRecord): WritingRecord {
  const out = emptyRecord();
  for (const src of [a, b]) {
    for (const [day, perDevice] of Object.entries(src.days)) {
      const into = (out.days[day] ??= {});
      for (const [dev, n] of Object.entries(perDevice)) into[dev] = Math.max(into[dev] ?? 0, n);
    }
    for (const [id, when] of Object.entries(src.achieved)) {
      const had = out.achieved[id];
      // A real date is more informative than "earlier"; of two dates, the earlier one is right.
      if (had === undefined || (had === EARLIER && when !== EARLIER) || (when !== EARLIER && had !== EARLIER && when < had)) out.achieved[id] = when;
    }
  }
  out.baselined = a.baselined || b.baselined;
  out.settings = b.settings.at > a.settings.at ? { ...b.settings } : { ...a.settings };
  return trim(out);
}

export const sameRecord = (a: WritingRecord, b: WritingRecord): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(r: WritingRecord) {
  const sort = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return { ...r, days: sort(Object.fromEntries(Object.entries(r.days).map(([d, v]) => [d, sort(v)]))), achieved: sort(r.achieved) };
}

/** The record with `words` added to today for this device. */
export function addDeviceWords(rec: WritingRecord, device: string, words: number, now: Date): WritingRecord {
  if (!(words > 0) || !KEY_RE.test(device)) return rec;
  const key = dayKey(now);
  const day = { ...(rec.days[key] ?? {}) };
  day[device] = (day[device] ?? 0) + words;
  return trim({ ...rec, days: { ...rec.days, [key]: day } });
}

/** Folds an older per-device record (from before sync existed) in as this device's own counts. */
export function withLegacyDays(rec: WritingRecord, device: string, legacy: Record<string, number>): WritingRecord {
  if (!KEY_RE.test(device)) return rec;
  const days = { ...rec.days };
  for (const [day, n] of Object.entries(legacy)) {
    if (!DAY_RE.test(day) || !(n > 0)) continue;
    days[day] = { ...(days[day] ?? {}), [device]: Math.max(days[day]?.[device] ?? 0, Math.round(n)) };
  }
  return trim({ ...rec, days });
}

export function updateSettings(rec: WritingRecord, patch: Partial<Omit<RecordSettings, "at">>, now = Date.now()): WritingRecord {
  const s = { ...rec.settings, ...patch, at: now };
  s.dailyGoal = clamp(s.dailyGoal, GOAL_LIMITS.dailyGoal);
  s.weeklyDays = clamp(s.weeklyDays, GOAL_LIMITS.weeklyDays);
  return { ...rec, settings: s };
}

// ---------- reading the record ----------

export type DayTotals = Map<string, number>;

/** Words written on each day, all devices added together. */
export function dayTotals(rec: WritingRecord): DayTotals {
  const out: DayTotals = new Map();
  for (const [day, perDevice] of Object.entries(rec.days)) {
    const sum = Object.values(perDevice).reduce((s, n) => s + n, 0);
    if (sum > 0) out.set(day, sum);
  }
  return out;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = (d: Date) => addDays(d, -d.getDay()); // Sunday first

/** Days in a row with writing, counting back from today. A day not yet written does not break a streak that ran up to yesterday. */
export function currentStreak(totals: DayTotals, today: Date): number {
  let d = today;
  if (!totals.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (totals.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return n;
}

export function longestStreak(totals: DayTotals): number {
  const days = [...totals.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of days) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    run = prev && dayKey(addDays(prev, 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }
  return best;
}

export function wordsWithPrefix(totals: DayTotals, prefix: string): number {
  let n = 0;
  for (const [k, v] of totals) if (k.startsWith(prefix)) n += v;
  return n;
}

export function wordsThisWeek(totals: DayTotals, today: Date): number {
  const start = startOfWeek(today);
  let n = 0;
  for (let i = 0; i < 7; i++) n += totals.get(dayKey(addDays(start, i))) ?? 0;
  return n;
}

export function daysWrittenThisWeek(totals: DayTotals, today: Date): number {
  const start = startOfWeek(today);
  let n = 0;
  for (let i = 0; i < 7; i++) if (totals.has(dayKey(addDays(start, i)))) n++;
  return n;
}

export function bestDay(totals: DayTotals): { day: string; words: number } | null {
  let best: { day: string; words: number } | null = null;
  for (const [day, words] of totals) if (!best || words > best.words || (words === best.words && day > best.day)) best = { day, words };
  return best;
}

// ---------- the heatmap ----------

export interface HeatCell {
  day: string;
  words: number;
  /** 0 (nothing) to 4 (goal reached). */
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
}

export interface HeatColumn {
  cells: HeatCell[];
  /** Month name to show above this column when a new month starts here. */
  month: string | null;
}

export function levelFor(words: number, goal: number): HeatCell["level"] {
  if (words <= 0) return 0;
  const r = words / Math.max(1, goal);
  return r < 0.25 ? 1 : r < 0.5 ? 2 : r < 1 ? 3 : 4;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `weeks` columns of 7 days (Sunday at the top), the last one containing today. */
export function heatmap(totals: DayTotals, today: Date, goal: number, weeks = 53): HeatColumn[] {
  const first = addDays(startOfWeek(today), -(weeks - 1) * 7);
  const todayKey = dayKey(today);
  const cols: HeatColumn[] = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const cells: HeatCell[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(first, w * 7 + i);
      const day = dayKey(date);
      const words = totals.get(day) ?? 0;
      cells.push({ day, words, level: levelFor(words, goal), future: day > todayKey });
    }
    // Label a column with its month when the month changes within or at the start of that week.
    const sunday = addDays(first, w * 7);
    const m = addDays(sunday, 6).getMonth();
    const label = m !== lastMonth && (w > 0 || sunday.getDate() <= 7) ? MONTHS[sunday.getDate() <= 7 || w === 0 ? sunday.getMonth() : m] : null;
    if (m !== lastMonth) lastMonth = m;
    cols.push({ cells, month: label });
  }
  return cols;
}

// ---------- milestones ----------

export interface Milestone {
  id: string;
  kind: "words" | "streak";
  target: number;
  title: string;
  detail: string;
  /** Progress towards the target right now. */
  current: number;
  /** Reached now, or recorded as reached before. */
  reached: boolean;
  /** The day it was reached, "earlier", or null. */
  when: string | null;
}

export const WORD_MILESTONES = [1000, 10000, 50000, 100000] as const;
export const STREAK_MILESTONES = [3, 7, 10, 30] as const;
const fmt = (n: number) => n.toLocaleString("en-US");

/** Every milestone with its progress. `totalWords` is the number of words across all the notes. */
export function milestones(rec: WritingRecord, totalWords: number, today: Date): Milestone[] {
  const totals = dayTotals(rec);
  const streak = currentStreak(totals, today);
  const longest = longestStreak(totals);
  const out: Milestone[] = [];
  for (const target of WORD_MILESTONES) {
    const id = `words-${target}`;
    const when = rec.achieved[id] ?? null;
    out.push({
      id, kind: "words", target, current: totalWords, when,
      title: `${fmt(target)} words`,
      detail: `Write ${fmt(target)} words across all your notes.`,
      reached: totalWords >= target || when !== null,
    });
  }
  for (const target of STREAK_MILESTONES) {
    const id = `streak-${target}`;
    const when = rec.achieved[id] ?? null;
    out.push({
      id, kind: "streak", target, current: streak, when,
      title: `${target}-day streak`,
      detail: `Write on ${target} days in a row.`,
      reached: longest >= target || when !== null,
    });
  }
  return out;
}

/**
 * Marks milestones as reached. The very first time, anything already met is marked "earlier" (so opening the app
 * does not fire a pile of celebrations); after that, newly met ones get today's date and are returned so they can be announced.
 */
export function recordAchievements(rec: WritingRecord, list: Milestone[], today: Date): { record: WritingRecord; announce: Milestone[] } {
  const met = list.filter((m) => m.reached && rec.achieved[m.id] === undefined);
  if (!met.length && rec.baselined) return { record: rec, announce: [] };
  const achieved = { ...rec.achieved };
  const date = dayKey(today);
  for (const m of met) achieved[m.id] = rec.baselined ? date : EARLIER;
  return { record: { ...rec, achieved, baselined: true }, announce: rec.baselined ? met : [] };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-09" as "Wed 9 Dec 2026". Written by hand so it reads the same on every device. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return `${DAY_NAMES[new Date(y, m - 1, d).getDay()]} ${d} ${FULL_MONTHS[m - 1]} ${y}`;
}
