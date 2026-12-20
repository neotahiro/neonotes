import { cleanUrl, normalizeDoi, type Author, type Source, type SourceType } from "./source";

/**
 * APA 7 reference list entries, the pure part (no editor, no browser).
 * An entry is a few runs of text; some are italic and a web address is a link.
 */

export interface Run { text: string; italic?: boolean; link?: string }
export type Entry = Run[];

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Types whose date shows month and day. */
export const FULL_DATE: SourceType[] = ["newspaper", "website", "news"];

// ---------- small helpers ----------

const t = (text: string): Run => ({ text });
const i = (text: string): Run => ({ text, italic: true });
const ENDS = /[.?!]$/;
/** Adds a full stop unless the text already ends with one (or ? or !). */
const end = (s: string): string => { const x = s.trim(); return !x || ENDS.test(x) ? x : `${x}.`; };

/** For sorting and comparing: no capitals, accents, spaces or punctuation. */
export function norm(s: string): string {
  const base = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const letters = base.replace(/[^\p{L}\p{N}]/gu, "");
  return letters || base.trim();
}

/** A title for sorting: without a leading A, An or The. */
const titleKey = (title: string): string => norm(title.replace(/^(a|an|the)\s+/i, ""));

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
}

// ---------- names ----------

const SUFFIX = /^(jr|sr|ii|iii|iv)$/i;
const firstLetter = (s: string): string => (Array.from(s)[0] ?? "").toUpperCase();
const initialOf = (token: string): string => token.split("-").filter(Boolean).map((p) => `${firstLetter(p)}.`).join("-");

/** "Jane Anne" or "J.A." or "Jean-Paul" become initials: ["J.", "A."], ["J.", "A."], ["J.-P."]. A suffix such as Jr. is kept apart. */
export function splitGiven(given: string): { initials: string[]; suffix: string } {
  const initials: string[] = [];
  let suffix = "";
  for (const raw of given.replace(/,/g, " ").split(/[\s.]+/).filter(Boolean)) {
    if (SUFFIX.test(raw)) {
      const low = raw.toLowerCase();
      suffix = low === "jr" ? "Jr." : low === "sr" ? "Sr." : raw.toUpperCase();
      continue;
    }
    if (raw.startsWith("-") && initials.length) { initials[initials.length - 1] += `-${initialOf(raw.slice(1))}`; continue; }
    initials.push(initialOf(raw.replace(/^-+/, "")));
  }
  return { initials, suffix };
}

/** "Smith, J. A." for a person; an organisation's name as it is. */
export function authorName(a: Author): string {
  if (a.org) return a.family;
  const { initials, suffix } = splitGiven(a.given);
  return `${a.family}${initials.length ? `, ${initials.join(" ")}` : ""}${suffix ? `, ${suffix}` : ""}`;
}

/** The names of the author element: one, "A, & B", "A, B, & C", and for 21 or more the first 19, ". . .", then the last. */
export function authorList(list: Author[]): string {
  const names = list.map(authorName);
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]}, & ${names[1]}`;
  if (names.length <= 20) return `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}`;
  return `${names.slice(0, 19).join(", ")}, . . . ${names[names.length - 1]}`;
}

/** An editor's name in the order people say it: "J. A. Smith". */
function editorName(a: Author): string {
  if (a.org) return a.family;
  const { initials } = splitGiven(a.given);
  return `${initials.length ? `${initials.join(" ")} ` : ""}${a.family}`;
}

function editorList(list: Author[]): string {
  const names = list.map(editorName);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}`;
}

// ---------- pieces ----------

/** "(2021, March 5)." or "(n.d.)." with a letter after the year when needed ("2021a"). */
function dateText(s: Source, suffix: string): string {
  if (s.year === "in press") return "(in press).";
  let text = s.year ? `${s.year}${suffix}` : `n.d.${suffix ? `-${suffix}` : ""}`;
  if (s.year && FULL_DATE.includes(s.type) && s.month) {
    text += `, ${MONTHS[Number(s.month) - 1]}`;
    if (s.day) text += ` ${s.day}`;
  }
  return `(${text}).`;
}

const fmtPages = (p: string): string => p.trim().replace(/(\w)\s*[-–—]\s*(\w)/g, "$1–$2");
const pagePrefix = (p: string): string => (/[-–—,]/.test(p) ? "pp." : "p.");

export function fmtEdition(e: string): string {
  const x = e.trim();
  if (!x) return "";
  if (/^\d+$/.test(x)) return Number(x) <= 1 ? "" : `${ordinal(Number(x))} ed.`;
  if (/^1(st)?$/i.test(x)) return "";
  if (/^\d+(st|nd|rd|th)$/i.test(x)) return `${x.toLowerCase()} ed.`;
  if (/\bed\.?$/i.test(x)) return end(x);
  return `${x} ed.`;
}

/** "5" becomes "Report No. 5"; text that already says what it is ("Technical Report 12", "No. 7") is kept. */
export function fmtReportNumber(n: string): string {
  const x = n.trim();
  if (!x) return "";
  if (/^(report|no\.|technical|working|policy|research|issue|discussion|special|bulletin|circular|document|publication|series)\b/i.test(x)) return x;
  return `Report No. ${x}`;
}

export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}, ${m[1]}` : "";
}

/** The title with its own full stop; italic types may have a bracket note after it, e.g. "(2nd ed.)". */
function titleRuns(title: string, italic: boolean, note = ""): Run[] {
  const text = title.trim();
  if (!text) return [];
  if (!italic) return [t(end(text))];
  if (!note) return ENDS.test(text) ? [i(text)] : [i(text), t(".")];
  return [i(text), t(` (${note}).`)];
}

const sameName = (a: string, b: string): boolean => !!a.trim() && norm(a) === norm(b);

function linkTail(s: Source, withRetrieved = false): Run[] {
  const address = normalizeDoi(s.doi) || cleanUrl(s.url);
  if (!address) return [];
  const prefix = withRetrieved && s.retrieved && !normalizeDoi(s.doi) ? `Retrieved ${longDate(s.retrieved)}, from ` : "";
  return [t(prefix ? ` ${prefix}` : " "), { text: address, link: address }];
}

const join = (parts: Run[][]): Entry => {
  const out: Run[] = [];
  for (const part of parts) {
    if (!part.length) continue;
    if (out.length && !/\s$/.test(out[out.length - 1].text) && !/^\s/.test(part[0].text)) out.push(t(" "));
    out.push(...part);
  }
  return out;
};

// ---------- the entry ----------

/** One reference list entry. `suffix` is the "a", "b" after the year when the same author has two works in one year. */
export function formatEntry(s: Source, suffix = ""): Entry {
  const authors = s.authors.length ? [t(end(authorList(s.authors)))] : [];
  const date = [t(dateText(s, suffix))];
  const authorText = authorList(s.authors);
  const orgAuthor = s.authors.length === 1 && s.authors[0].org;
  const publisher = s.publisher.trim() && !(orgAuthor && sameName(s.publisher, authorText)) ? [t(end(s.publisher))] : [];

  let title: Run[] = [];
  let tail: Run[] = [];

  switch (s.type) {
    case "journal": {
      title = titleRuns(s.title, false);
      const bits: Run[] = [];
      if (s.container.trim()) bits.push(i(s.container.trim()));
      if (s.volume.trim()) {
        if (bits.length) bits.push(t(", "));
        bits.push(i(s.volume.trim()));
        if (s.issue.trim()) bits.push(t(`(${s.issue.trim()})`));
      }
      if (s.pages.trim()) {
        if (bits.length) bits.push(t(", "));
        bits.push(t(fmtPages(s.pages)));
      }
      if (bits.length) bits.push(t("."));
      tail = join([bits, linkTail(s)]);
      break;
    }
    case "newspaper": {
      title = titleRuns(s.title, false);
      const bits: Run[] = [];
      if (s.container.trim()) bits.push(i(s.container.trim()));
      if (s.pages.trim()) bits.push(t(`${bits.length ? ", " : ""}${fmtPages(s.pages)}`));
      if (bits.length) bits.push(t("."));
      tail = join([bits, linkTail(s)]);
      break;
    }
    case "book": {
      title = titleRuns(s.title, true, fmtEdition(s.edition));
      tail = join([publisher, linkTail(s)]);
      break;
    }
    case "chapter": {
      title = titleRuns(s.title, false);
      const note = [fmtEdition(s.edition), s.pages.trim() ? `${pagePrefix(s.pages)} ${fmtPages(s.pages)}` : ""].filter(Boolean).join(", ");
      const eds = s.editors.length ? `${editorList(s.editors)} (${s.editors.length > 1 ? "Eds." : "Ed."}), ` : "";
      const book: Run[] = [t(`In ${eds}`)];
      if (s.container.trim()) {
        book.push(i(s.container.trim()));
        book.push(t(note ? ` (${note}).` : "."));
      } else book.push(t(note ? `(${note}).` : ""));
      tail = join([book, publisher, linkTail(s)]);
      break;
    }
    case "report":
    case "agency": {
      title = titleRuns(s.title, true, fmtReportNumber(s.number));
      tail = join([publisher, linkTail(s)]);
      break;
    }
    case "website":
    case "news": {
      title = titleRuns(s.title, true);
      const site = s.site.trim() && !(orgAuthor && sameName(s.site, authorText)) ? [t(end(s.site))] : [];
      tail = join([site, linkTail(s, true)]);
      break;
    }
  }

  // With no author, the title takes its place and the date follows it.
  const entry = s.authors.length ? join([authors, date, title, tail]) : join([title, date, tail]);
  if (entry.length && /^\s/.test(entry[0].text)) entry[0] = { ...entry[0], text: entry[0].text.trimStart() };
  return entry;
}

// ---------- lists ----------

export const toText = (e: Entry): string => e.map((r) => r.text).join("");

const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toHtml(e: Entry): string {
  return e
    .map((r) => {
      const text = escapeHtml(r.text);
      if (r.link) return `<a href="${escapeHtml(r.link)}">${text}</a>`;
      return r.italic ? `<em>${text}</em>` : text;
    })
    .join("");
}

const yearOrder = (s: Source): number => (s.year === "in press" ? 100000 : s.year ? Number(s.year) : -1);

/** How an entry is placed in the list: its authors (or its title when there are none), then year, then title. */
function sortKey(s: Source): { names: string[]; year: number; title: string } {
  const names = s.authors.length ? s.authors.map((a) => `${norm(a.family)}\u0001${a.org ? "" : norm(splitGiven(a.given).initials.join(""))}`) : [titleKey(s.title)];
  return { names, year: yearOrder(s), title: titleKey(s.title) };
}

export function compareSources(a: Source, b: Source): number {
  const x = sortKey(a);
  const y = sortKey(b);
  for (let k = 0; k < Math.max(x.names.length, y.names.length); k++) {
    // Fewer authors first: "Smith, J." comes before "Smith, J., & Lee, K."
    if (x.names[k] === undefined) return -1;
    if (y.names[k] === undefined) return 1;
    const c = x.names[k].localeCompare(y.names[k], "en");
    if (c !== 0) return c;
  }
  return x.year - y.year || x.title.localeCompare(y.title, "en") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The "a", "b", "c" after the year for works by the same author(s) in the same year (alphabetical by title). */
export function yearSuffixes(list: Source[]): Map<string, string> {
  const groups = new Map<string, Source[]>();
  for (const s of list) {
    if (s.year === "in press") continue;
    const who = s.authors.length ? s.authors.map((a) => `${norm(a.family)}|${norm(a.given)}`).join(";") : `title:${titleKey(s.title)}`;
    const key = `${who}#${s.year}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const out = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((p, q) => titleKey(p.title).localeCompare(titleKey(q.title), "en") || (p.id < q.id ? -1 : 1));
    group.forEach((s, n) => { if (n < 26) out.set(s.id, "abcdefghijklmnopqrstuvwxyz"[n]); });
  }
  return out;
}

export interface ListEntry { source: Source; entry: Entry; suffix: string }

/** A finished, ordered reference list for these sources. */
export function buildReferences(sources: Source[]): ListEntry[] {
  const suffixes = yearSuffixes(sources);
  return [...sources].sort(compareSources).map((source) => {
    const suffix = suffixes.get(source.id) ?? "";
    return { source, suffix, entry: formatEntry(source, suffix) };
  });
}

/** What to put into the note: a centred bold "References" and one paragraph per entry with a hanging indent. */
export function referencesHtml(list: ListEntry[]): string {
  const head = `<p style="text-align: center"><strong>References</strong></p>`;
  return head + list.map((e) => `<p data-indent-style="hanging">${toHtml(e.entry)}</p>`).join("");
}

// ---------- checks ----------

export const ORG_WORDS = /organi[sz]ation|ministry|department|agency|association|bank|council|commission|institute|university|college|office|bureau|programme|program|fund|union|committee|board|centre|center|service|society|authority|foundation|group|company|inc\b|ltd\b|nations|government|network|forum|panel|unit|survey|statistics/i;

/** Gentle warnings about an entry (never blocks saving). */
export function checkSource(s: Source): string[] {
  const out: string[] = [];
  if (!s.title.trim()) out.push("A title is needed.");
  for (const a of s.authors) {
    if (a.org && /^\S+\s+\S+(\s+\S+)?$/.test(a.family) && !ORG_WORDS.test(a.family)) {
      out.push(`“${a.family}” has no comma, so it is treated as an organisation. For a person, write Family, Given (for example Smith, Jane).`);
      break;
    }
  }
  if (!s.authors.length) out.push("No author: the title goes first, as APA says.");
  if (!s.year) out.push("No year: it will show as (n.d.).");
  const words = s.title.trim().split(/\s+/).slice(1).filter((w) => w.length > 3 && /^\p{L}/u.test(w));
  const capitals = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  if (words.length >= 3 && capitals / words.length > 0.7) out.push("The title looks like Title Case. APA uses sentence case for article, book, chapter, report and page titles: a capital only on the first word, names, and the first word after a colon.");
  if (s.doi.trim() && !normalizeDoi(s.doi)) out.push("The DOI wasn’t recognised, so it was left out. It should look like 10.1234/abcd.");
  if (s.url.trim() && !cleanUrl(s.url)) out.push("The web address wasn’t recognised, so it was left out. It should start with https://");
  if (s.type === "journal") {
    if (!s.container.trim()) out.push("Add the journal’s name.");
    if (!s.volume.trim()) out.push("Journal articles usually need a volume.");
    if (!normalizeDoi(s.doi) && !cleanUrl(s.url)) out.push("Add the DOI if the article has one.");
  }
  if (s.type === "newspaper" && !s.container.trim()) out.push("Add the newspaper’s name.");
  if (s.type === "chapter") {
    if (!s.container.trim()) out.push("Add the title of the book the chapter is in.");
    if (!s.editors.length) out.push("Edited books need the editors. Skip this only if the book has none.");
  }
  if (s.type === "book" && !s.publisher.trim()) out.push("Add the publisher.");
  if ((s.type === "report" || s.type === "agency") && !s.publisher.trim() && !(s.authors.length === 1 && s.authors[0].org)) out.push("Add the publisher (it can be left out when the organisation is also the author).");
  if ((s.type === "website" || s.type === "news") && !cleanUrl(s.url)) out.push("Add the web address.");
  return out;
}
