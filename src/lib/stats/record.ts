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
  /** "2026-12-13" to a bit for each hour of that day (0 to 23, local time) in which words were written. All devices combined. */
  hours: Record<string, number>;
  /** Milestone id to the day it was reached, or "earlier" for ones already reached when tracking began. */
  achieved: Record<string, string>;
  /** Which version of the milestone list has had its already-met milestones marked "earlier" (so new milestones never fire as a pile). */
  baseline: number;
  settings: RecordSettings;
}

export const EARLIER = "earlier";
export const DEFAULT_SETTINGS: RecordSettings = { dailyGoal: 300, weeklyDays: 5, celebrate: true, at: 0 };
export const GOAL_LIMITS = { dailyGoal: [10, 20000], weeklyDays: [1, 7] } as const;

export const emptyRecord = (): WritingRecord => ({ v: 1, days: {}, hours: {}, achieved: {}, baseline: 0, settings: { ...DEFAULT_SETTINGS } });

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const KEEP_DAYS = 3700; // about ten years, so long-term milestones (a thousand writing days) can be reached
const ALL_HOURS = 0xffffff;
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
  if (typeof r.hours === "object" && r.hours !== null) {
    for (const [day, mask] of Object.entries(r.hours as Record<string, unknown>)) {
      if (DAY_RE.test(day) && typeof mask === "number" && Number.isInteger(mask) && mask > 0 && mask <= ALL_HOURS) out.hours[day] = mask;
    }
  }
  if (typeof r.achieved === "object" && r.achieved !== null) {
    for (const [id, when] of Object.entries(r.achieved as Record<string, unknown>)) {
      if (/^[a-z]+-\d+$/.test(id) && typeof when === "string" && (when === EARLIER || DAY_RE.test(when))) out.achieved[id] = when;
    }
  }
  out.baseline = typeof r.baseline === "number" && Number.isFinite(r.baseline) ? Math.max(0, Math.floor(r.baseline)) : r.baselined === true ? 1 : 0;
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
  if (keys.length > KEEP_DAYS) for (const k of keys.slice(0, keys.length - KEEP_DAYS)) { delete rec.days[k]; delete rec.hours[k]; }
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
    for (const [day, mask] of Object.entries(src.hours)) out.hours[day] = (out.hours[day] ?? 0) | mask;
    for (const [id, when] of Object.entries(src.achieved)) {
      const had = out.achieved[id];
      // A real date is more informative than "earlier"; of two dates, the earlier one is right.
      if (had === undefined || (had === EARLIER && when !== EARLIER) || (when !== EARLIER && had !== EARLIER && when < had)) out.achieved[id] = when;
    }
  }
  out.baseline = Math.max(a.baseline, b.baseline);
  out.settings = b.settings.at > a.settings.at ? { ...b.settings } : { ...a.settings };
  return trim(out);
}

export const sameRecord = (a: WritingRecord, b: WritingRecord): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(r: WritingRecord) {
  const sort = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return { ...r, days: sort(Object.fromEntries(Object.entries(r.days).map(([d, v]) => [d, sort(v)]))), hours: sort(r.hours), achieved: sort(r.achieved) };
}

/** The record with `words` added to today for this device. */
export function addDeviceWords(rec: WritingRecord, device: string, words: number, now: Date): WritingRecord {
  if (!(words > 0) || !KEY_RE.test(device)) return rec;
  const key = dayKey(now);
  const day = { ...(rec.days[key] ?? {}) };
  day[device] = (day[device] ?? 0) + words;
  const hours = { ...rec.hours, [key]: (rec.hours[key] ?? 0) | (1 << now.getHours()) };
  return trim({ ...rec, days: { ...rec.days, [key]: day }, hours });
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

/** Raise this when milestones are added: ones already met at that point are marked "earlier" instead of being announced. */
export const MILESTONE_VERSION = 3;

/** What is counted across all the notes and settings (the record itself only knows about days). Fields added later are optional. */
export interface NoteStats {
  words: number;
  notes: number;
  longestNote: number;
  tags: number;
  footnotes: number;
  /** Notes of 5,000 words or more. */
  longNotes?: number;
  folders?: number;
  /** The most folders a note sits inside, one within another. */
  depth?: number;
  /** Links from one note to another, across all notes. */
  links?: number;
  /** The most links in a single note. */
  mostLinks?: number;
  /** How many different notes are linked to. */
  linkedNotes?: number;
  quotes?: number;
  comments?: number;
  replies?: number;
  /** Notes with a question mark in them. */
  questionNotes?: number;
  /** Which of these exact word counts some note has: 6, 50, 100, 777. */
  exactWords?: number[];
  dictionaryWords?: number;
  savedSearches?: number;
}

export const NO_STATS: NoteStats = { words: 0, notes: 0, longestNote: 0, tags: 0, footnotes: 0 };

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary" | "secret";

export const RARITY_POINTS: Record<Exclude<Rarity, "secret">, number> = { common: 10, uncommon: 25, rare: 50, epic: 100, legendary: 250 };
export const RARITY_LABEL: Record<Rarity, string> = { common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legendary: "Legendary", secret: "Secret" };

export interface Milestone {
  id: string;
  group: string;
  title: string;
  detail: string;
  target: number;
  /** Progress towards the target right now. */
  current: number;
  /** Reached now, or recorded as reached before. */
  reached: boolean;
  /** The day it was reached, "earlier", or null. */
  when: string | null;
  rarity: Rarity;
  points: number;
  /** A secret milestone shows only a hint until it is reached. */
  secret: boolean;
  hint?: string;
}

export const MILESTONE_GROUPS: { id: string; title: string }[] = [
  { id: "words", title: "Total words" },
  { id: "streak", title: "Writing streaks" },
  { id: "days", title: "Days of writing" },
  { id: "bigday", title: "Big days" },
  { id: "goaldays", title: "Daily goal" },
  { id: "habits", title: "Habits and comebacks" },
  { id: "time", title: "Time of day" },
  { id: "dates", title: "Special dates" },
  { id: "notes", title: "Notes" },
  { id: "longnote", title: "Long reads" },
  { id: "craft", title: "Craft and curiosities" },
  { id: "web", title: "Links between notes" },
  { id: "organise", title: "Order" },
  { id: "tags", title: "Tags" },
  { id: "footnotes", title: "Footnotes" },
  { id: "tools", title: "Tools and devices" },
];

/** Writer ranks, earned by points. */
export const RANKS: { at: number; title: string }[] = [
  { at: 0, title: "Blank Page" },
  { at: 25, title: "Scribbler" },
  { at: 100, title: "Notetaker" },
  { at: 250, title: "Wordsmith" },
  { at: 500, title: "Storyteller" },
  { at: 900, title: "Author" },
  { at: 1500, title: "Novelist" },
  { at: 2300, title: "Chronicler" },
  { at: 3200, title: "Laureate" },
  { at: 4500, title: "Grand Master" },
];

export function rankFor(points: number): { title: string; next: { title: string; at: number } | null; from: number } {
  let i = 0;
  while (i + 1 < RANKS.length && points >= RANKS[i + 1].at) i++;
  const next = RANKS[i + 1] ?? null;
  return { title: RANKS[i].title, next: next && { title: next.title, at: next.at }, from: RANKS[i].at };
}

export const totalPoints = (list: Milestone[]): number => list.reduce((s, m) => s + (m.reached ? m.points : 0), 0);

const fmt = (n: number) => n.toLocaleString("en-US");

// ----- reading the days -----

const dayNum = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const partsOf = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
};

/** Weekends (a Saturday and the Sunday after it) with writing on both days. */
function weekendDays(totals: DayTotals): number[] {
  const out: number[] = [];
  for (const key of totals.keys()) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (date.getDay() === 6 && totals.has(dayKey(addDays(date, 1)))) out.push(dayNum(key));
  }
  return out;
}

/** The most weekends in a row with writing on both the Saturday and the Sunday. */
export function longestWeekendRun(totals: DayTotals): number {
  const sats = new Set(weekendDays(totals));
  let best = 0;
  for (const s of sats) {
    if (sats.has(s - 7)) continue; // not the start of a run
    let n = 1;
    while (sats.has(s + 7 * n)) n++;
    best = Math.max(best, n);
  }
  return best;
}

/** Times you started writing again after a gap of at least `gap` empty days. */
function returns(days: number[], gap: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] - 1 >= gap) out.push(i);
  return out;
}

/** Times you started writing again after at least a week without it. */
function comebacks(totals: DayTotals): number {
  return returns([...totals.keys()].sort().map(dayNum), 7).length;
}

/** Comebacks after a month away that were followed by a week of writing in a row. */
function phoenixes(totals: DayTotals): number {
  const days = [...totals.keys()].sort().map(dayNum);
  let n = 0;
  for (const i of returns(days, 30)) {
    let run = 1;
    while (i + run < days.length && days[i + run] === days[i + run - 1] + 1) run++;
    if (run >= 7) n++;
  }
  return n;
}

/** Times you missed exactly one day and were back the very next day. */
function neverMissedTwice(totals: DayTotals): number {
  const days = [...totals.keys()].sort().map(dayNum);
  let n = 0;
  for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] === 2) n++;
  return n;
}

/** The most days with writing in a single calendar year, and the most different months in one year. */
function yearBests(totals: DayTotals): { days: number; months: number } {
  const days = new Map<string, number>();
  const months = new Map<string, Set<string>>();
  for (const key of totals.keys()) {
    const y = key.slice(0, 4);
    days.set(y, (days.get(y) ?? 0) + 1);
    (months.get(y) ?? months.set(y, new Set()).get(y)!).add(key.slice(5, 7));
  }
  return { days: Math.max(0, ...days.values()), months: Math.max(0, ...[...months.values()].map((m) => m.size)) };
}

const NIGHT_HOURS = 0b1111; // 00:00 to 03:59
const EARLY_HOURS = 0b1110000; // 04:00 to 06:59
const popcount = (n: number) => { let c = 0; for (let x = n; x; x &= x - 1) c++; return c; };

function daysWithHours(rec: WritingRecord, mask: number): number {
  let n = 0;
  for (const m of Object.values(rec.hours)) if (m & mask) n++;
  return n;
}

const utcNext = (day: string): string => {
  const t = new Date(dayNum(day) * 86_400_000 + 86_400_000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
};

/** Whether words were written in the last hour of a day and the first hour of the next one. */
function midnightCrossed(rec: WritingRecord): boolean {
  return Object.entries(rec.hours).some(([day, m]) => (m & (1 << 23)) !== 0 && ((rec.hours[utcNext(day)] ?? 0) & 1) !== 0);
}

const isPalindromeDay = (key: string) => {
  const digits = key.replaceAll("-", "");
  return digits === [...digits].reverse().join("");
};

/** Every milestone with its progress. */
export function milestones(rec: WritingRecord, stats: NoteStats, today: Date): Milestone[] {
  const totals = dayTotals(rec);
  const keys = [...totals.keys()].sort();
  const streak = currentStreak(totals, today);
  const longest = longestStreak(totals);
  const best = bestDay(totals)?.words ?? 0;
  const goalDays = [...totals.values()].filter((w) => w >= rec.settings.dailyGoal).length;
  const years = yearBests(totals);
  const out: Milestone[] = [];

  interface Opts { rarity: Rarity; points?: number; prefix?: string; hint?: string }
  const add = (group: string, target: number, title: string, detail: string, current: number, reachedNow: boolean, o: Opts) => {
    const id = `${o.prefix ?? group}-${target}`;
    const when = rec.achieved[id] ?? null;
    const secret = o.rarity === "secret";
    const points = secret ? (o.points ?? 75) : RARITY_POINTS[o.rarity];
    out.push({ id, group, title, detail, target, current, when, reached: reachedNow || when !== null, rarity: o.rarity, points, secret, ...(o.hint ? { hint: o.hint } : {}) });
  };
  /** A list of steps of one kind of milestone: [target, rarity, title, extra sentence]. */
  const tiers = (group: string, current: number, steps: [number, Rarity, string, string?][], detail: (t: number) => string, prefix = group, reachedWith = current) => {
    for (const [t, rarity, title, extra] of steps) add(group, t, title, `${detail(t)}${extra ? ` ${extra}` : ""}`, current, reachedWith >= t, { rarity, prefix });
  };
  const once = (group: string, prefix: string, title: string, detail: string, done: boolean, o: Omit<Opts, "prefix">) => add(group, 1, title, detail, done ? 1 : 0, done, { ...o, prefix });

  // Total words
  tiers("words", stats.words, [
    [500, "common", "First pages", "About a page and a half."],
    [1000, "common", "The first thousand"],
    [2500, "uncommon", "Warming up", "A good magazine feature."],
    [5000, "uncommon", "Short story", "About the length of one."],
    [10000, "rare", "Novelette", "A novelette’s worth."],
    [25000, "rare", "Short novel", "A short novel, or a couple of thesis chapters."],
    [50000, "epic", "A novel", "A full novel, longer than The Great Gatsby."],
    [75000, "epic", "A proper book", "Longer than most novels."],
    [100000, "epic", "Six figures", "Longer than Nineteen Eighty-Four."],
    [250000, "legendary", "Two thick novels", "More than two thick novels."],
    [500000, "legendary", "Half a million", "Closing in on the length of War and Peace."],
    [1000000, "legendary", "Word millionaire", "A million words."],
  ], (t) => `Write ${fmt(t)} words across all your notes.`);

  // Streaks
  tiers("streak", streak, [
    [3, "common", "Three in a row"],
    [7, "common", "A Week of Words", "A full week."],
    [10, "uncommon", "Double digits"],
    [14, "uncommon", "A fortnight", "A fortnight."],
    [21, "uncommon", "Habit formed", "They say it takes about this long."],
    [30, "rare", "The Long Haul", "A whole month."],
    [50, "rare", "Fifty and counting"],
    [100, "epic", "Iron Discipline", "A hundred days."],
    [200, "epic", "Two hundred days"],
    [365, "legendary", "The Unbroken Year", "A whole year."],
  ], (t) => `Write on ${t} days in a row.`, "streak", longest); // reached by your longest run; the bar shows the current one

  // Days of writing
  tiers("days", totals.size, [
    [10, "common", "Just Getting Started"],
    [25, "common", "Twenty-five days"],
    [50, "uncommon", "Fifty days"],
    [100, "uncommon", "Century of days"],
    [200, "rare", "The Dedicated"],
    [365, "rare", "A year’s worth"],
    [500, "epic", "Five hundred days"],
    [1000, "legendary", "Thousand Days"],
  ], (t) => `Write on ${t === 1000 ? "1,000" : t} different days, not necessarily in a row.`);

  // Big days
  tiers("bigday", best, [
    [500, "common", "A good day"],
    [1000, "uncommon", "A thousand in a day"],
    [2500, "rare", "On a roll"],
    [5000, "epic", "Marathon Session"],
    [10000, "legendary", "Ten thousand in a day"],
  ], (t) => `Write ${fmt(t)} words in a single day.`);

  // Daily goal
  tiers("goaldays", goalDays, [
    [1, "common", "Goal met"],
    [10, "common", "Goal met 10 times"],
    [30, "uncommon", "Goal met 30 times"],
    [100, "rare", "Goal met 100 times"],
    [365, "epic", "A year of goals"],
  ], (t) => `Reach your daily word goal on ${t === 1 ? "a day" : `${t} days`}.`);

  // Habits and comebacks
  const weekends = weekendDays(totals).length;
  once("habits", "weekend", "Weekend writer", "Write on a Saturday and the Sunday after it.", weekends >= 1, { rarity: "common" });
  const back = comebacks(totals);
  once("habits", "comeback", "Welcome back", "Start writing again after a break of a week or more.", back >= 1, { rarity: "uncommon" });
  const run = longestWeekendRun(totals);
  tiers("habits", run, [[4, "uncommon", "Weekend Regular"], [12, "epic", "Weekend Warrior", "Twelve weekends running."]], (t) => `Write on both Saturday and Sunday for ${t} weekends in a row.`, "warrior");
  const missed = neverMissedTwice(totals);
  tiers("habits", missed, [[3, "uncommon", "Bounce back"], [10, "rare", "Never Miss Twice"]], (t) => `Miss a day of writing, then be back the very next day. Do this ${t} times.`, "never");
  const phoenix = phoenixes(totals);
  once("habits", "phoenix", "Phoenix", "Come back after a month or more away, and then write for 7 days in a row. Coming back counts for more than never leaving.", phoenix >= 1, { rarity: "epic" });
  tiers("habits", years.months, [[12, "rare", "Through Every Season", "Every month of the year."]], () => "Write in every month of one calendar year.", "seasons");
  tiers("habits", years.days, [[200, "epic", "The Year of Writing", "That is more days than not."], [300, "legendary", "The Year of Words"]], (t) => `Write on ${t} different days in one calendar year.`, "year");

  // Time of day
  const night = daysWithHours(rec, NIGHT_HOURS);
  tiers("time", night, [[3, "uncommon", "Night Owl"], [10, "rare", "Night Shift"]], (t) => `Write between midnight and 4 a.m. on ${t} different days.`, "owl");
  const early = daysWithHours(rec, EARLY_HOURS);
  tiers("time", early, [[3, "uncommon", "Early Riser"], [10, "rare", "Early Bird"]], (t) => `Write between 4 and 7 a.m. on ${t} different days.`, "early");
  const seen = Object.values(rec.hours).reduce((a, m) => a | m, 0);
  const parts = [0x00003f, 0x000fc0, 0x03f000, 0xfc0000].filter((p) => seen & p).length;
  tiers("time", parts, [[4, "uncommon", "Round the Clock", "Night, morning, afternoon and evening."]], () => "Write in all four parts of the day: night, morning, afternoon and evening.", "clock");
  const hoursSeen = popcount(seen);
  tiers("time", hoursSeen, [[24, "legendary", "Every Hour", "A word in every single hour."]], () => "Write at least once in each of the 24 hours of the day, over any number of days.", "hours");
  once("time", "midnight", "Midnight Oil", "Write on both sides of midnight.", midnightCrossed(rec), { rarity: "secret", points: 75, hint: "Some writers don’t stop when the clock does." });

  // Special dates
  const parts2 = keys.map((k) => ({ k, ...partsOf(k) }));
  once("dates", "palin", "Palindrome Day", "Write on a date that reads the same backwards, like 2030-03-02.", keys.some(isPalindromeDay), { rarity: "secret", points: 100, hint: "Some dates read the same in both directions." });
  once("dates", "twin", "Twin Date", "Write on a day whose number matches its month, like 11 November or 12 December.", parts2.some((p) => p.m === p.d), { rarity: "secret", points: 75, hint: "Some days are twins." });
  once("dates", "newyear", "New Year’s Page", "Write on the first of January.", parts2.some((p) => p.m === 1 && p.d === 1), { rarity: "uncommon" });
  once("dates", "leap", "Leap Day", "Write on the 29th of February.", parts2.some((p) => p.m === 2 && p.d === 29), { rarity: "secret", points: 150, hint: "A day that only comes around now and then." });
  once("dates", "friday", "Friday the 13th", "Write on a Friday the 13th.", parts2.some((p) => p.d === 13 && new Date(p.y, p.m - 1, p.d).getDay() === 5), { rarity: "secret", points: 75, hint: "Unlucky for some." });
  const first = parts2[0];
  once("dates", "anniv", "Anniversary", "Write on the same day of the year as your first day of writing, in a later year.", !!first && parts2.some((p) => p.y > first.y && p.m === first.m && p.d === first.d), { rarity: "secret", points: 100, hint: "Where did it all begin?" });

  // Notes
  tiers("notes", stats.notes, [
    [10, "common", "Ten notes"],
    [25, "common", "Twenty-five notes"],
    [50, "uncommon", "Fifty notes"],
    [100, "uncommon", "A hundred notes"],
    [250, "rare", "A shelf of notes"],
    [500, "epic", "Five hundred notes"],
    [1000, "legendary", "A thousand notes"],
  ], (t) => `Have ${fmt(t)} notes.`);

  // Long reads
  tiers("longnote", stats.longestNote, [
    [1000, "uncommon", "A 1,000-word note"],
    [5000, "rare", "A 5,000-word note"],
    [10000, "epic", "A 10,000-word note"],
    [40000, "legendary", "The Novella", "Forty thousand words in a single note."],
  ], (t) => `Write a single note of ${fmt(t)} words.`);
  tiers("longnote", stats.longNotes ?? 0, [[3, "rare", "Three long ones"], [10, "legendary", "The Masterpiece Collection"]], (t) => `Have ${t} notes of 5,000 words or more.`, "longcount");

  // Craft and curiosities
  const exact = new Set(stats.exactWords ?? []);
  once("craft", "drabble", "Drabble", "Have a complete note of exactly 100 words.", exact.has(100), { rarity: "uncommon" });
  once("craft", "fifty", "Fifty-Word Story", "Have a note of exactly 50 words.", exact.has(50), { rarity: "rare" });
  once("craft", "sixword", "Six-Word Story", "Have a note of exactly 6 words. Hemingway’s favourite length, so they say.", exact.has(6), { rarity: "rare" });
  once("craft", "lucky", "Lucky Number", "Have a note of exactly 777 words.", exact.has(777), { rarity: "secret", points: 100, hint: "Some word counts feel lucky." });
  tiers("craft", stats.questionNotes ?? 0, [[20, "uncommon", "Curious Mind"], [100, "rare", "A Hundred Questions"]], (t) => `Have ${t} notes with a question in them.`, "questions");
  tiers("craft", stats.quotes ?? 0, [[10, "common", "Quote Collector"], [50, "uncommon", "Anthology"], [100, "rare", "Quotable"]], (t) => `Save ${t} quotations (the quote block) across your notes.`, "quotes");
  tiers("craft", stats.comments ?? 0, [[10, "common", "Margin Notes"], [50, "uncommon", "Marginalia"]], (t) => `Add ${t} comments to your own text.`, "comments");
  tiers("craft", stats.replies ?? 0, [[5, "uncommon", "In Conversation"], [25, "rare", "Talking to Myself", "Someone has to."]], (t) => `Write ${t} replies under your own comments.`, "replies");

  // Links between notes
  tiers("web", stats.links ?? 0, [[10, "uncommon", "Connector"], [50, "rare", "Web of Thoughts"], [200, "epic", "Spider’s Web"]], (t) => `Link from one note to another ${t} times.`, "links");
  tiers("web", stats.mostLinks ?? 0, [[10, "rare", "Web Weaver", "One note, ten doors."]], (t) => `Have a single note with ${t} or more links to other notes.`, "weaver");
  tiers("web", stats.linkedNotes ?? 0, [[20, "rare", "Hub"], [100, "epic", "A Mind Map"]], (t) => `Link to ${t} different notes.`, "linked");

  // Order
  tiers("organise", stats.folders ?? 0, [[5, "uncommon", "The Organizer"], [20, "rare", "Filing System"]], (t) => `Have ${t} folders.`, "folders");
  const depth = stats.depth ?? 0;
  add("organise", 4, "The Architect", "Keep a note four folders deep, with at least 50 notes in all.", depth, depth >= 4 && stats.notes >= 50, { rarity: "rare", prefix: "nest" });

  // Tags
  tiers("tags", stats.tags, [
    [5, "common", "Labelled"],
    [10, "uncommon", "Polymath", "Ten different corners of your mind."],
    [20, "rare", "Tag Collector"],
    [50, "epic", "Taxonomist"],
  ], (t) => `Use ${t} different tags.`);

  // Footnotes
  tiers("footnotes", stats.footnotes, [
    [1, "common", "First footnote"],
    [10, "common", "Ten footnotes"],
    [25, "uncommon", "Careful Scholar"],
    [100, "rare", "Footnote Fiend", "A very careful scholar."],
    [500, "epic", "Apparatus"],
  ], (t) => `Add ${t} footnote${t === 1 ? "" : "s"} across your notes.`);

  // Tools and devices
  tiers("tools", stats.dictionaryWords ?? 0, [[10, "common", "Lexicographer"], [50, "uncommon", "Your own dictionary"]], (t) => `Add ${t} words to your personal dictionary.`, "dict");
  tiers("tools", stats.savedSearches ?? 0, [[3, "uncommon", "Bookmarked"]], (t) => `Save ${t} searches.`, "searches");
  let twoDevices = 0;
  for (const per of Object.values(rec.days)) if (Object.values(per).filter((n) => n > 0).length >= 2) twoDevices++;
  once("tools", "screens", "Two Screens", "Write on two devices on the same day.", twoDevices >= 1, { rarity: "uncommon" });
  tiers("tools", twoDevices, [[10, "rare", "Everywhere I Go"]], (t) => `Write on two devices on the same day, ${t} times.`, "doubles");

  return out;
}

/**
 * Marks milestones as reached. When the milestone list has grown (or on the very first run), anything already met is
 * marked "earlier", so opening the app does not fire a pile of celebrations. After that, newly met ones get today's
 * date and are returned so they can be announced.
 */
export function recordAchievements(rec: WritingRecord, list: Milestone[], today: Date): { record: WritingRecord; announce: Milestone[] } {
  const met = list.filter((m) => m.reached && rec.achieved[m.id] === undefined);
  const rebaseline = rec.baseline < MILESTONE_VERSION;
  if (!met.length && !rebaseline) return { record: rec, announce: [] };
  const achieved = { ...rec.achieved };
  const date = dayKey(today);
  for (const m of met) achieved[m.id] = rebaseline ? EARLIER : date;
  return { record: { ...rec, achieved, baseline: MILESTONE_VERSION }, announce: rebaseline ? [] : met };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-09" as "Wed 9 Dec 2026". Written by hand so it reads the same on every device. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return `${DAY_NAMES[new Date(y, m - 1, d).getDay()]} ${d} ${FULL_MONTHS[m - 1]} ${y}`;
}
