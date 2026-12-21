import { compareSources, norm, splitGiven, yearSuffixes, type Run } from "./apa";
import type { Author, Source, SourceType } from "./source";

/**
 * In-text citations in APA 7, the pure part: "(Smith & Lee, 2021)", "Smith et al. (2021)", "(Smith, 2021, p. 15)".
 * It also works out which sources a note cites, and what each citation and the reference list should show right now.
 */

export interface CiteOptions {
  /** "paren": (Smith, 2021). "narr": Smith (2021). "year": (2021), for when the author is named in the sentence. */
  mode: "paren" | "narr" | "year";
  /** A page or other place in the work: "15", "15-17", "para. 4". */
  locator: string;
  /** Words before the first source in brackets: "see", "e.g.,". */
  prefix: string;
  /** Narrative only: Smith’s (2021). */
  possessive?: boolean;
}

export const ITALIC_TITLE: SourceType[] = ["book", "report", "agency", "website", "news"];

const t = (text: string): Run => ({ text });
const i = (text: string): Run => ({ text, italic: true });

const MINOR = new Set(["a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "as", "at", "by", "in", "of", "off", "on", "per", "to", "up", "via", "if"]);

/** The first few words of a title in Title Case, the way APA writes it in the text. */
export function inTextTitle(title: string): string {
  const all = title.trim().split(/\s+/).filter(Boolean);
  const cut = all.length > 5;
  const words = all.slice(0, 5);
  const bareOf = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // A shortened title never ends on a small word such as "of" or "and".
  while (cut && words.length > 1 && MINOR.has(bareOf(words[words.length - 1]))) words.pop();
  let capNext = true;
  const out = words.map((w, n) => {
    const keep = /\d/.test(w) || /\p{Ll}\p{Lu}/u.test(w) || /^\p{Lu}{2,}[\p{Lu}\d]*\W*$/u.test(w);
    let x = keep ? w : w.toLowerCase();
    if (!keep && (capNext || (!cut && n === words.length - 1) || !MINOR.has(bareOf(w)))) x = x.replace(/\p{L}/u, (c) => c.toUpperCase());
    capNext = /[:?!]$/.test(w);
    return x;
  });
  return out.join(" ").replace(/[,:;.\-–—]+$/, "");
}

/**
 * What the whole set of cited sources needs, so that two citations never look the same:
 * initials for authors who share a surname ("A. Smith" and "J. Smith"), and more names for works with
 * three or more authors that would otherwise both read "Kapoor et al., 2017".
 */
export interface Naming {
  /** Surnames (normalised) that need initials in the text. */
  initialFor: Set<string>;
  /** Source id to how many authors to name before "et al.". */
  names: Map<string, number>;
}

/** What is known about the other citations in the note when one is written. */
export interface CiteContext {
  naming?: Naming;
  /** Organisations (see abbrKey) that an earlier citation in the note has already introduced with their short name. */
  later?: Set<string>;
}

const personKey = (a: Author): string => `${norm(a.family)}|${norm(a.given)}`;

export function namingFor(list: Source[]): Naming {
  const initialsOf = new Map<string, Set<string>>();
  for (const s of list) {
    for (const a of s.authors) {
      if (a.org) continue;
      const k = norm(a.family);
      const ini = norm(splitGiven(a.given).initials.join(""));
      if (!initialsOf.has(k)) initialsOf.set(k, new Set());
      (initialsOf.get(k) as Set<string>).add(ini);
    }
  }
  const initialFor = new Set<string>();
  for (const [k, set] of initialsOf) if (set.size > 1) initialFor.add(k);

  const names = new Map<string, number>();
  const byFirst = new Map<string, Source[]>();
  for (const s of list) {
    if (s.authors.length < 3) continue;
    const key = `${norm(s.authors[0].family)}#${s.year}`;
    byFirst.set(key, [...(byFirst.get(key) ?? []), s]);
  }
  for (const group of byFirst.values()) {
    const lists = new Map<string, Source>();
    for (const s of group) lists.set(s.authors.map(personKey).join(";"), s);
    if (lists.size < 2) continue;
    const distinct = [...lists.values()];
    for (const a of distinct) {
      let need = 1;
      for (const b of distinct) {
        if (a === b) continue;
        let d = 0;
        while (d < a.authors.length && d < b.authors.length && personKey(a.authors[d]) === personKey(b.authors[d])) d++;
        need = Math.max(need, d + 1);
      }
      for (const s of group) if (s.authors.map(personKey).join(";") === a.authors.map(personKey).join(";")) names.set(s.id, need);
    }
  }
  return { initialFor, names };
}

function surname(a: Author, naming?: Naming): string {
  if (a.org || !naming?.initialFor.has(norm(a.family))) return a.family;
  const { initials } = splitGiven(a.given);
  return initials.length ? `${initials.join(" ")} ${a.family}` : a.family;
}

function authorShort(authors: Author[], narrative: boolean, naming?: Naming, id = ""): string {
  if (authors.length === 0) return "";
  const names = authors.map((a) => surname(a, naming));
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} ${narrative ? "and" : "&"} ${names[1]}`;
  const k = naming?.names.get(id) ?? 1;
  if (k >= names.length) return `${names.slice(0, -1).join(", ")}, ${narrative ? "and" : "&"} ${names[names.length - 1]}`;
  return `${names.slice(0, Math.max(1, k)).join(", ")}${k > 1 ? "," : ""} et al.`;
}

/** The key of an organisation that is the only author of a source with a short name ("WHO"), or "" for any other source. */
export function abbrKey(s: Source): string {
  const a = s.authors[0];
  if (s.authors.length !== 1 || !a.org || !(s.abbr ?? "").trim()) return "";
  return `org:${norm(a.family)}`;
}

export function yearText(s: Source, suffix: string): string {
  if (s.year === "in press") return "in press";
  return s.year ? `${s.year}${suffix}` : `n.d.${suffix ? `-${suffix}` : ""}`;
}

/** "15" becomes "p. 15", "15-17" becomes "pp. 15–17", and words ("para. 4", "Chapter 2") are kept as typed. */
export function fmtLocator(text: string): string {
  const x = text.trim().replace(/\s+/g, " ");
  if (!x) return "";
  if (/^[A-Za-z]?\d+[A-Za-z]?$/.test(x)) return `p. ${x}`;
  if (/^[A-Za-z]?\d+\s*[-–—]\s*[A-Za-z]?\d+$/.test(x) || /^\d+(\s*,\s*\d+)+$/.test(x)) return `pp. ${x.replace(/\s*[-–—]\s*/g, "–").replace(/\s*,\s*/g, ", ")}`;
  return x;
}

interface Who { runs: Run[]; comma: boolean; key: string; /** Narrative only: the short name that goes in the brackets with the year. */ abbr?: string }

/** How a source is named in the text: its authors, or (with none) the start of its title. */
function who(s: Source, narrative: boolean, ctx: CiteContext): Who {
  if (s.authors.length) {
    const short = authorShort(s.authors, narrative, ctx.naming, s.id);
    const key = norm(short);
    const ak = abbrKey(s);
    if (ak) {
      const abbr = (s.abbr ?? "").trim();
      if (ctx.later?.has(ak)) return { runs: [t(abbr)], comma: false, key };
      return narrative ? { runs: [t(short)], comma: false, key, abbr } : { runs: [t(`${short} [${abbr}]`)], comma: false, key };
    }
    return { runs: [t(short)], comma: false, key };
  }
  const title = inTextTitle(s.title);
  const key = `title:${norm(title)}`;
  if (ITALIC_TITLE.includes(s.type)) return { runs: [i(title)], comma: false, key };
  return narrative ? { runs: [t(`“${title}”`)], comma: false, key } : { runs: [t(`“${title},”`)], comma: true, key };
}

interface Group { who: Who; years: string[] }

function groups(list: Source[], suffixes: Map<string, string>, narrative: boolean, ctx: CiteContext): Group[] {
  const out: Group[] = [];
  for (const s of list) {
    const w = who(s, narrative, ctx);
    const year = yearText(s, suffixes.get(s.id) ?? "");
    const last = out[out.length - 1];
    if (last && last.who.key === w.key) last.years.push(year);
    else out.push({ who: w, years: [year] });
  }
  return out;
}

/**
 * The text of one citation for these sources (all of them cited together), in the order APA wants:
 * alphabetical, with works by the same author joined: (Smith, 2018, 2020; Wong & Lee, 2019).
 */
export function citationLabel(cited: Source[], suffixes: Map<string, string>, o: CiteOptions, ctx: CiteContext = {}): Run[] {
  const list = [...cited].sort(compareSources);
  if (!list.length) return [t("(?)")];
  const loc = list.length === 1 ? fmtLocator(o.locator) : "";
  const gs = groups(list, suffixes, o.mode === "narr", ctx);

  if (o.mode === "year") {
    const years = gs.flatMap((g) => g.years);
    return [t(`(${years.join(", ")}${loc ? `, ${loc}` : ""})`)];
  }

  if (o.mode === "narr") {
    const own = o.possessive === true && gs.length === 1;
    const pieces = gs.map((g): Run[] => [...g.who.runs, ...(own ? [t("’s")] : []), t(` (${g.who.abbr ? `${g.who.abbr}, ` : ""}${g.years.join(", ")}${gs.length === 1 && loc ? `, ${loc}` : ""})`)]);
    if (pieces.length === 1) return pieces[0];
    const out: Run[] = [];
    pieces.forEach((p, n) => {
      if (n > 0) out.push(t(pieces.length === 2 ? " and " : n === pieces.length - 1 ? ", and " : ", "));
      out.push(...p);
    });
    return out;
  }

  const out: Run[] = [t("(")];
  const prefix = o.prefix.trim();
  if (prefix) out.push(t(`${prefix} `));
  gs.forEach((g, n) => {
    if (n > 0) out.push(t("; "));
    out.push(...g.who.runs, t(`${g.who.comma ? " " : ", "}${g.years.join(", ")}`));
  });
  if (loc) out.push(t(`, ${loc}`));
  out.push(t(")"));
  return out;
}

export const labelText = (runs: Run[]): string => runs.map((r) => r.text).join("");

// ---------- keeping a note's citations and reference list up to date ----------

/** A copy of a source as it is kept inside a note: no timestamp, never "gone". */
export function snapshotOf(s: Source): Source {
  return { ...s, t: 0, gone: false };
}

export interface CiteNodeInfo { ids: string[]; mode: "paren" | "narr" | "year"; locator: string; prefix: string; possessive?: boolean; label: Run[] }

export interface SyncPlan {
  /** The citation (by position in the order given) whose label must change, with the new label. */
  labels: { index: number; label: Run[] }[];
  /** The reference lists (by position in the order given) whose sources must change, with the new sources. */
  lists: { index: number; sources: Source[] }[];
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * What needs to change in a note. A source is taken from the library when it is there, otherwise from the copy the note's
 * reference list kept. A citation whose sources can't all be found is left as it is, so a device that hasn't loaded the
 * library yet never blanks anything.
 */
export function planSync(cites: CiteNodeInfo[], lists: Source[][], library: Record<string, Source>): SyncPlan {
  const kept = new Map<string, Source>();
  for (const list of lists) for (const s of list) kept.set(s.id, s);
  const resolved = new Map<string, Source>();
  for (const c of cites) {
    for (const id of c.ids) {
      if (resolved.has(id)) continue;
      const live = library[id];
      if (live && !live.gone) resolved.set(id, snapshotOf(live));
      else if (kept.has(id)) resolved.set(id, kept.get(id) as Source);
    }
  }
  const sources = [...resolved.values()];
  const suffixes = yearSuffixes(sources);
  const naming = namingFor(sources);
  const introduced = new Set<string>();
  const labels: SyncPlan["labels"] = [];
  // Citations are taken in the order they appear in the note: the first one to name an organisation spells it out in full.
  cites.forEach((c, index) => {
    const found = c.ids.map((id) => resolved.get(id)).filter((s): s is Source => !!s);
    if (!found.length || found.length !== c.ids.length) return;
    const later = new Set<string>();
    if (c.mode !== "year") {
      const now = new Set<string>();
      for (const s of found) {
        const k = abbrKey(s);
        if (!k) continue;
        if (introduced.has(k) && !now.has(k)) later.add(k);
        else { introduced.add(k); now.add(k); }
      }
    }
    const label = citationLabel(found, suffixes, c, { naming, later });
    if (!same(label, c.label)) labels.push({ index, label });
  });
  const wanted = [...sources].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: SyncPlan["lists"] = [];
  lists.forEach((list, index) => { if (!same(list, wanted)) out.push({ index, sources: wanted }); });
  return { labels, lists: out };
}
