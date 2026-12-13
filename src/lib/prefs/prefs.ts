import { NO_FILTERS, type Modified, type SearchFilters } from "../search/search";

/**
 * Small personal settings that follow you between devices: your own dictionary words and saved searches.
 * Pure code (no browser), so it can be tested on its own.
 *
 * Every item carries the time it was last changed, and when two copies disagree the newer change wins.
 * Removed items stay behind as "gone" markers for a while, so a removal on one device also reaches the others.
 */

export interface WordEntry { on: boolean; t: number }
export interface SavedSearch { name: string; query: string; filters: SearchFilters; gone: boolean; t: number }
export interface Prefs {
  v: 1;
  words: Record<string, WordEntry>;
  searches: Record<string, SavedSearch>;
}

export const LIMITS = { words: 5000, wordLength: 60, searches: 100, name: 80, query: 300, keep: 365 * 24 * 3600 * 1000 };
/** Words that already existed on a device before syncing was added count as old, so any real change beats them. */
export const LEGACY_TIME = 1;

const KEY_RE = /^[A-Za-z0-9_-]{1,40}$/;
const MODIFIED: Modified[] = ["any", "day", "week", "month", "year"];

export const emptyPrefs = (): Prefs => ({ v: 1, words: {}, searches: {} });

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const text = (s: unknown, max: number): string | null => (typeof s === "string" ? s.trim().slice(0, max) : null);
const idOf = (s: unknown): string | null => (typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : null);

function sanitizeFilters(f: unknown): SearchFilters {
  const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
  return {
    folderId: idOf(o.folderId),
    tag: text(o.tag, 60) || null,
    modified: MODIFIED.includes(o.modified as Modified) ? (o.modified as Modified) : "any",
    pinnedOnly: o.pinnedOnly === true,
  };
}

/** Turns anything read from storage or from the server into a safe, tidy Prefs. */
export function sanitizePrefs(input: unknown, now = Date.now()): Prefs {
  const out = emptyPrefs();
  if (!input || typeof input !== "object") return out;
  const src = input as { words?: unknown; searches?: unknown };
  const cutoff = now - LIMITS.keep;
  if (src.words && typeof src.words === "object") {
    for (const [word, e] of Object.entries(src.words as Record<string, unknown>)) {
      const w = word.trim().replace(/’/g, "'");
      if (!w || w.length > LIMITS.wordLength || /\s/.test(w) || !e || typeof e !== "object") continue;
      const { on, t } = e as { on?: unknown; t?: unknown };
      if (!finite(t) || typeof on !== "boolean") continue;
      if (!on && t < cutoff) continue; // an old removal has reached every device by now
      if (Object.keys(out.words).length >= LIMITS.words) break;
      out.words[w] = { on, t };
    }
  }
  if (src.searches && typeof src.searches === "object") {
    for (const [id, e] of Object.entries(src.searches as Record<string, unknown>)) {
      if (!KEY_RE.test(id) || !e || typeof e !== "object") continue;
      const s = e as Record<string, unknown>;
      const name = text(s.name, LIMITS.name);
      const query = text(s.query, LIMITS.query);
      if (!finite(s.t) || name === null || query === null) continue;
      const gone = s.gone === true;
      if (gone && s.t < cutoff) continue;
      if (Object.keys(out.searches).length >= LIMITS.searches * 2) break;
      out.searches[id] = { name, query, filters: sanitizeFilters(s.filters), gone, t: s.t };
    }
  }
  return out;
}

/** Combines two copies. For each word or search the more recent change wins; nothing else is lost. */
export function mergePrefs(a: Prefs, b: Prefs): Prefs {
  const out = emptyPrefs();
  for (const src of [a, b]) {
    for (const [w, e] of Object.entries(src.words)) {
      const had = out.words[w];
      if (!had || e.t > had.t) out.words[w] = { ...e };
    }
    for (const [id, s] of Object.entries(src.searches)) {
      const had = out.searches[id];
      if (!had || s.t > had.t) out.searches[id] = { ...s, filters: { ...s.filters } };
    }
  }
  return out;
}

const sortObj = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
export const samePrefs = (a: Prefs, b: Prefs): boolean =>
  JSON.stringify({ w: sortObj(a.words), s: sortObj(a.searches) }) === JSON.stringify({ w: sortObj(b.words), s: sortObj(b.searches) });

/** The words to treat as correct, sorted. */
export function personalWords(p: Prefs): string[] {
  return Object.entries(p.words).filter(([, e]) => e.on).map(([w]) => w).sort((x, y) => x.localeCompare(y));
}

/** Makes the list of personal words equal to `words`: new ones are switched on, dropped ones switched off. */
export function withPersonalWords(p: Prefs, words: string[], now: number): Prefs {
  const want = new Set(words);
  const next = { ...p.words };
  let changed = false;
  for (const w of want) {
    if (!next[w]?.on) { next[w] = { on: true, t: Math.max(now, (next[w]?.t ?? 0) + 1) }; changed = true; }
  }
  for (const [w, e] of Object.entries(p.words)) {
    if (e.on && !want.has(w)) { next[w] = { on: false, t: Math.max(now, e.t + 1) }; changed = true; }
  }
  return changed ? { ...p, words: next } : p;
}

/** Saved searches that have not been removed, oldest first. */
export function liveSearches(p: Prefs): (SavedSearch & { id: string })[] {
  return Object.entries(p.searches).filter(([, s]) => !s.gone).map(([id, s]) => ({ id, ...s })).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
}

export function addSearch(p: Prefs, id: string, name: string, query: string, filters: SearchFilters, now: number): Prefs {
  if (!KEY_RE.test(id)) return p;
  const cleanName = name.trim().slice(0, LIMITS.name) || query.trim().slice(0, LIMITS.name) || "Saved search";
  if (liveSearches(p).length >= LIMITS.searches) return p;
  return { ...p, searches: { ...p.searches, [id]: { name: cleanName, query: query.trim().slice(0, LIMITS.query), filters: { ...filters }, gone: false, t: now } } };
}

export function removeSearch(p: Prefs, id: string, now: number): Prefs {
  const s = p.searches[id];
  if (!s || s.gone) return p;
  return { ...p, searches: { ...p.searches, [id]: { ...s, gone: true, t: Math.max(now, s.t + 1) } } };
}

export const isPlainSearch = (query: string, f: SearchFilters): boolean =>
  query.trim() === "" && f.folderId === NO_FILTERS.folderId && f.tag === NO_FILTERS.tag && f.modified === NO_FILTERS.modified && f.pinnedOnly === NO_FILTERS.pinnedOnly;
