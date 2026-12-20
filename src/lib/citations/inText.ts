import { compareSources, norm, yearSuffixes, type Run } from "./apa";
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

function authorShort(authors: Author[], narrative: boolean): string {
  if (authors.length === 0) return "";
  if (authors.length === 1) return authors[0].family;
  if (authors.length === 2) return `${authors[0].family} ${narrative ? "and" : "&"} ${authors[1].family}`;
  return `${authors[0].family} et al.`;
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

interface Who { runs: Run[]; comma: boolean; key: string }

/** How a source is named in the text: its authors, or (with none) the start of its title. */
function who(s: Source, narrative: boolean): Who {
  if (s.authors.length) return { runs: [t(authorShort(s.authors, narrative))], comma: false, key: norm(authorShort(s.authors, narrative)) };
  const title = inTextTitle(s.title);
  const key = `title:${norm(title)}`;
  if (ITALIC_TITLE.includes(s.type)) return { runs: [i(title)], comma: false, key };
  return narrative ? { runs: [t(`“${title}”`)], comma: false, key } : { runs: [t(`“${title},”`)], comma: true, key };
}

interface Group { who: Who; years: string[] }

function groups(list: Source[], suffixes: Map<string, string>, narrative: boolean): Group[] {
  const out: Group[] = [];
  for (const s of list) {
    const w = who(s, narrative);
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
export function citationLabel(cited: Source[], suffixes: Map<string, string>, o: CiteOptions): Run[] {
  const list = [...cited].sort(compareSources);
  if (!list.length) return [t("(?)")];
  const loc = list.length === 1 ? fmtLocator(o.locator) : "";
  const gs = groups(list, suffixes, o.mode === "narr");

  if (o.mode === "year") {
    const years = gs.flatMap((g) => g.years);
    return [t(`(${years.join(", ")}${loc ? `, ${loc}` : ""})`)];
  }

  if (o.mode === "narr") {
    const own = o.possessive === true && gs.length === 1;
    const pieces = gs.map((g): Run[] => [...g.who.runs, ...(own ? [t("’s")] : []), t(` (${g.years.join(", ")}${gs.length === 1 && loc ? `, ${loc}` : ""})`)]);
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
  const labels: SyncPlan["labels"] = [];
  cites.forEach((c, index) => {
    const found = c.ids.map((id) => resolved.get(id)).filter((s): s is Source => !!s);
    if (!found.length || found.length !== c.ids.length) return;
    const label = citationLabel(found, suffixes, c);
    if (!same(label, c.label)) labels.push({ index, label });
  });
  const wanted = [...sources].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: SyncPlan["lists"] = [];
  lists.forEach((list, index) => { if (!same(list, wanted)) out.push({ index, sources: wanted }); });
  return { labels, lists: out };
}
