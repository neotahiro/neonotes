/**
 * Citations, the pure part: what a source is, how it is cleaned up, and how two copies of the library (from two
 * devices) are combined. No browser code here, so it can be tested on its own.
 *
 * Every source carries the time it was last changed, and when two copies disagree the newer change wins. A removed
 * source stays behind as a "gone" marker for a while, so a removal on one device also reaches the others.
 */

export const SOURCE_TYPES = ["journal", "newspaper", "book", "chapter", "report", "agency", "website", "news"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** A person (family + given names) or an organisation (the whole name in `family`, `org` true). */
export interface Author { family: string; given: string; org: boolean }

export interface Source {
  /** Never reused; the same on every device. */
  id: string;
  type: SourceType;
  authors: Author[];
  /** Only used by chapters in edited books. */
  editors: Author[];
  /** "2021", "in press", or "" for no date (n.d.). */
  year: string;
  /** "1" to "12", or "". Only newspapers and web pages show it. */
  month: string;
  day: string;
  title: string;
  /** The journal, the newspaper, or (for a chapter) the book it is in. */
  container: string;
  volume: string;
  issue: string;
  pages: string;
  edition: string;
  publisher: string;
  /** The website's name. */
  site: string;
  /** A report's number. */
  number: string;
  /** Short name of an organisation that is the only author: "WHO". Used in the text after the first citation. */
  abbr: string;
  /** A DOI, in any usual spelling. It is shown as https://doi.org/... */
  doi: string;
  url: string;
  /** "2026-12-19": for pages that change and are not archived. */
  retrieved: string;
  gone: boolean;
  t: number;
}

export interface Library { v: 1; items: Record<string, Source> }

export const LIMITS = { items: 3000, authors: 100, short: 300, title: 600, url: 2000, keep: 365 * 24 * 3600 * 1000 };

export const emptyLibrary = (): Library => ({ v: 1, items: {} });

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "10.1000/xyz", "doi:10.1000/xyz" or any doi.org link all become "https://doi.org/10.1000/xyz". Anything else gives "". */
export function normalizeDoi(input: string): string {
  let s = input.trim().replace(/^doi:\s*/i, "");
  s = s.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  try { s = decodeURIComponent(s); } catch { /* keep as typed */ }
  s = s.trim();
  return /^10\.\d{4,9}\/\S+$/.test(s) ? `https://doi.org/${s}` : "";
}

/** Only web addresses are kept (never javascript: and the like). */
export function cleanUrl(input: string): string {
  const s = input.trim();
  if (!/^https?:\/\/[^\s<>"]+$/i.test(s) || s.length > LIMITS.url) return "";
  try { new URL(s); return s; } catch { return ""; }
}

function sanitizeAuthors(list: unknown): Author[] {
  if (!Array.isArray(list)) return [];
  const out: Author[] = [];
  for (const a of list) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const family = clean(o.family, LIMITS.short);
    if (!family) continue;
    const org = o.org === true;
    out.push({ family, given: org ? "" : clean(o.given, LIMITS.short), org });
    if (out.length >= LIMITS.authors) break;
  }
  return out;
}

/** Turns anything read from storage or the server into a safe, tidy Source, or null when it can't be one. */
export function sanitizeSource(id: unknown, raw: unknown, now = Date.now()): Source | null {
  if (typeof id !== "string" || !ID_RE.test(id) || !raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!finite(o.t)) return null;
  const type = SOURCE_TYPES.includes(o.type as SourceType) ? (o.type as SourceType) : null;
  if (!type) return null;
  const gone = o.gone === true;
  if (gone && o.t < now - LIMITS.keep) return null;
  const yearRaw = clean(o.year, 10).toLowerCase();
  const year = /^\d{1,4}$/.test(yearRaw) || yearRaw === "in press" ? yearRaw : "";
  const monthN = Math.round(Number(clean(o.month, 2)));
  const month = Number.isFinite(monthN) && monthN >= 1 && monthN <= 12 && clean(o.month, 2) !== "" ? String(monthN) : "";
  const dayN = Math.round(Number(clean(o.day, 2)));
  const day = month && Number.isFinite(dayN) && dayN >= 1 && dayN <= 31 && clean(o.day, 2) !== "" ? String(dayN) : "";
  const retrieved = /^\d{4}-\d{2}-\d{2}$/.test(clean(o.retrieved, 10)) ? clean(o.retrieved, 10) : "";
  const doiText = clean(o.doi, LIMITS.url);
  return {
    id, type, gone, t: o.t,
    authors: sanitizeAuthors(o.authors),
    editors: sanitizeAuthors(o.editors),
    year, month, day,
    title: clean(o.title, LIMITS.title),
    container: clean(o.container, LIMITS.title),
    volume: clean(o.volume, 30), issue: clean(o.issue, 30), pages: clean(o.pages, 60), edition: clean(o.edition, 40),
    publisher: clean(o.publisher, LIMITS.short), site: clean(o.site, LIMITS.short), number: clean(o.number, 80), abbr: clean(o.abbr, 30),
    doi: normalizeDoi(doiText), url: cleanUrl(clean(o.url, LIMITS.url)), retrieved,
  };
}

export function sanitizeLibrary(input: unknown, now = Date.now()): Library {
  const out = emptyLibrary();
  if (!input || typeof input !== "object") return out;
  const items = (input as { items?: unknown }).items;
  if (!items || typeof items !== "object") return out;
  for (const [id, raw] of Object.entries(items as Record<string, unknown>)) {
    const s = sanitizeSource(id, raw, now);
    if (!s) continue;
    if (Object.keys(out.items).length >= LIMITS.items * 2) break;
    out.items[id] = s;
  }
  return out;
}

/** Combines two copies. For each source the more recent change wins; nothing else is lost. */
export function mergeLibrary(a: Library, b: Library): Library {
  const out = emptyLibrary();
  for (const src of [a, b]) {
    for (const [id, s] of Object.entries(src.items)) {
      const had = out.items[id];
      if (!had || s.t > had.t || (s.t === had.t && JSON.stringify(s) > JSON.stringify(had))) out.items[id] = s;
    }
  }
  return out;
}

const sortKeys = (lib: Library) => Object.fromEntries(Object.entries(lib.items).sort(([x], [y]) => (x < y ? -1 : 1)));
export const sameLibrary = (a: Library, b: Library): boolean => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

/** The sources that have not been removed, newest change first. */
export function liveSources(lib: Library): Source[] {
  return Object.values(lib.items).filter((s) => !s.gone).sort((x, y) => y.t - x.t || (x.id < y.id ? -1 : 1));
}

export function blankSource(id: string, type: SourceType, now: number): Source {
  return {
    id, type, authors: [], editors: [], year: "", month: "", day: "", title: "", container: "", volume: "", issue: "", pages: "",
    edition: "", publisher: "", site: "", number: "", abbr: "", doi: "", url: "", retrieved: "", gone: false, t: now,
  };
}

/** Adds a source or replaces the one with the same id. Returns the library unchanged when the source is not usable or is a copy of what is already there. */
export function saveSource(lib: Library, source: Source, now: number): Library {
  const next = sanitizeSource(source.id, { ...source, gone: false, t: now }, now);
  if (!next || !next.title) return lib;
  const had = lib.items[next.id];
  if (!had && liveSources(lib).length >= LIMITS.items) return lib;
  if (had && !had.gone) {
    const same = JSON.stringify({ ...had, t: 0 }) === JSON.stringify({ ...next, t: 0 });
    if (same) return lib;
    next.t = Math.max(now, had.t + 1);
  }
  return { ...lib, items: { ...lib.items, [next.id]: next } };
}

export function removeSource(lib: Library, id: string, now: number): Library {
  const s = lib.items[id];
  if (!s || s.gone) return lib;
  return { ...lib, items: { ...lib.items, [id]: { ...s, gone: true, t: Math.max(now, s.t + 1) } } };
}

/** Reads "Smith, Jane A." lines (or ones separated by ;) into authors. A line without a comma is an organisation (or a single name). */
export function parseAuthors(text: string): Author[] {
  const out: Author[] = [];
  for (const raw of text.split(/\n|;/)) {
    const line = raw.replace(/\s+/g, " ").trim().replace(/^&\s*/, "");
    if (!line) continue;
    const comma = line.indexOf(",");
    if (comma < 0) out.push({ family: line.slice(0, LIMITS.short), given: "", org: true });
    else {
      const family = line.slice(0, comma).trim();
      const given = line.slice(comma + 1).trim();
      if (family) out.push({ family: family.slice(0, LIMITS.short), given: given.slice(0, LIMITS.short), org: false });
    }
    if (out.length >= LIMITS.authors) break;
  }
  return out;
}

/** The text a person edits: one author per line, "Family, Given". */
export function authorsToText(list: Author[]): string {
  return list.map((a) => (a.org ? a.family : a.given ? `${a.family}, ${a.given}` : `${a.family},`)).join("\n");
}
