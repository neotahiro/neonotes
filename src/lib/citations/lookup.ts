import { norm, ORG_WORDS } from "./apa";
import { normalizeDoi, type Author, type Source, type SourceType } from "./source";

/**
 * Filling in a source automatically, the pure part: working out what was typed (DOI, ISBN, web address, or a title)
 * and turning what Crossref, DataCite, Open Library, Google Books or a web page say into the fields of a source.
 * The network part is on the server (lookupServer.ts). Nothing here touches the network, so it can be tested on its own.
 */

export type Patch = Partial<Omit<Source, "id" | "gone" | "t">>;
export interface Lookup { patch: Patch; notes: string[] }
export interface Candidate { doi: string; title: string; authors: string; year: string; container: string }

export type Query =
  | { kind: "doi"; value: string }
  | { kind: "isbn"; value: string }
  | { kind: "url"; value: string }
  | { kind: "title"; value: string }
  | { kind: "none" };

// ---------- what was typed ----------

export function isbnValid(isbn: string): boolean {
  if (/^\d{13}$/.test(isbn)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(isbn[i]) * (i % 2 === 0 ? 1 : 3);
    return sum % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(isbn)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (isbn[i] === "X" ? 10 : Number(isbn[i])) * (10 - i);
    return sum % 11 === 0;
  }
  return false;
}

export function classifyQuery(input: string): Query {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text || text.length > 2000) return { kind: "none" };
  const doi = normalizeDoi(text);
  if (doi) return { kind: "doi", value: doi.replace("https://doi.org/", "") };
  if (/^https?:\/\//i.test(text) && !/\s/.test(text)) return { kind: "url", value: text };
  if (/^www\.[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(text)) return { kind: "url", value: `https://${text}` };
  const isbn = text.replace(/^isbn(-1[03])?:?\s*/i, "").replace(/[\s-]/g, "").toUpperCase();
  if (/^(\d{13}|\d{9}[\dX])$/.test(isbn) && isbnValid(isbn)) return { kind: "isbn", value: isbn };
  if (text.length >= 8) return { kind: "title", value: text };
  return { kind: "none" };
}

// ---------- text helpers ----------

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d{1,7});/g, (_, n: string) => { const c = Number(n); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => { const c = parseInt(h, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED[name.toLowerCase()] ?? m);
}

/** Text from a field that may hold tags (Crossref titles can have <i> and <sub>) and entities. */
export function plain(s: unknown): string {
  return typeof s === "string" ? decodeEntities(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim() : "";
}

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const first = (v: unknown): string => { const a = arr(v); return a.length ? str(a[0]) : str(v); };

/** Makes a title sentence case: capital on the first word and after a colon; names are lowercased too, so check them. */
export function sentenceCase(title: string): string {
  const hasLower = /\p{Ll}/u.test(title);
  let capNext = true;
  return title
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok.trim()) return tok;
      const keep = /\d/.test(tok) || /\p{Ll}\p{Lu}/u.test(tok) || (hasLower && /^\p{Lu}{2,}[\p{Lu}\d]*[.,;:!?)"”’]*$/u.test(tok));
      let out = keep ? tok : tok.toLowerCase();
      if (capNext) out = out.replace(/\p{L}/u, (c) => c.toUpperCase());
      capNext = /[:?!]$/.test(tok) || /^[—–]$/.test(tok);
      return out;
    })
    .join("");
}

// ---------- names ----------

const PARTICLES = new Set(["van", "von", "de", "der", "den", "del", "della", "di", "da", "dos", "du", "la", "le", "bin", "ibn", "al", "el", "ter", "ten"]);
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

/** "Jane A. Smith" or "Smith, Jane A." as a person; a single word becomes an organisation. */
export function personFromFull(full: string): Author | null {
  const s = full.replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (s.includes(",")) {
    const comma = s.indexOf(",");
    const family = s.slice(0, comma).trim();
    const given = s.slice(comma + 1).trim();
    return family ? { family, given, org: false } : null;
  }
  const tokens = s.split(" ");
  if (tokens.length === 1) return { family: s, given: "", org: true };
  let suffix = "";
  if (tokens.length > 2 && SUFFIX.test(tokens[tokens.length - 1])) suffix = tokens.pop() ?? "";
  const familyTokens = [tokens.pop() ?? ""];
  while (tokens.length > 1 && PARTICLES.has(tokens[tokens.length - 1].toLowerCase())) familyTokens.unshift(tokens.pop() ?? "");
  return { family: familyTokens.join(" "), given: [...tokens, suffix].filter(Boolean).join(" "), org: false };
}

export function looksLikeOrg(name: string): boolean {
  const s = name.trim();
  return !s.includes(" ") || ORG_WORDS.test(s) || /\d/.test(s) || /^[\p{Lu}\d&.\- ]{2,}$/u.test(s) || /&| and /i.test(s);
}

/** A name read from a web page: an organisation or a person. */
function webAuthor(name: string): Author | null {
  const s = name.replace(/\s+/g, " ").trim();
  if (!s || s.length > 120 || /^https?:\/\//i.test(s)) return null;
  if (looksLikeOrg(s) && !s.includes(",")) return { family: s, given: "", org: true };
  return personFromFull(s);
}

/** A byline such as "Jane Smith and John Doe" or "Smith, Jane; Doe, John" as a list of authors. */
export function splitByline(text: string): Author[] {
  const s = text.replace(/^by\s+/i, "").replace(/\s+/g, " ").trim();
  if (!s) return [];
  let parts: string[];
  if (s.includes(";")) parts = s.split(";");
  else if (/ and | & /i.test(s) && !ORG_WORDS.test(s)) parts = s.split(/,?\s+(?:and|&)\s+|,\s+/i);
  else if ((s.match(/,/g) ?? []).length >= 2) parts = s.split(",");
  else if (s.includes(",") && s.split(",")[0].trim().includes(" ")) parts = s.split(",");
  else parts = [s];
  return parts.map((p) => webAuthor(p)).filter((a): a is Author => !!a);
}

// ---------- dates ----------

export function parseDate(text: string): { year: string; month: string; day: string } | null {
  const s = text.trim();
  const iso = /^(\d{4})(?:[-/.](\d{1,2}))?(?:[-/.](\d{1,2}))?/.exec(s);
  if (iso) {
    const month = iso[2] && Number(iso[2]) >= 1 && Number(iso[2]) <= 12 ? String(Number(iso[2])) : "";
    const day = month && iso[3] && Number(iso[3]) >= 1 && Number(iso[3]) <= 31 ? String(Number(iso[3])) : "";
    return { year: iso[1], month, day };
  }
  const d = new Date(s);
  if (s && !Number.isNaN(d.getTime()) && d.getFullYear() > 1000) return { year: String(d.getFullYear()), month: String(d.getMonth() + 1), day: String(d.getDate()) };
  return null;
}

function dateParts(v: unknown): { year: string; month: string; day: string } | null {
  const parts = arr(arr(obj(v)["date-parts"])[0]);
  const y = Number(parts[0]);
  if (!Number.isFinite(y) || y < 1000) return null;
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const month = m >= 1 && m <= 12 ? String(m) : "";
  return { year: String(y), month, day: month && d >= 1 && d <= 31 ? String(d) : "" };
}

// ---------- Crossref ----------

const CROSSREF_TYPES: Record<string, SourceType> = {
  "journal-article": "journal", book: "book", monograph: "book", "edited-book": "book", "reference-book": "book", dissertation: "book",
  "book-chapter": "chapter", "book-section": "chapter", "reference-entry": "chapter", "proceedings-article": "chapter",
  report: "report", "report-component": "report", "report-series": "report", "posted-content": "report",
};

function crossrefAuthors(list: unknown): Author[] {
  const out: Author[] = [];
  for (const raw of arr(list)) {
    const a = obj(raw);
    const family = plain(a.family);
    const given = plain(a.given);
    const name = plain(a.name);
    if (family) out.push({ family, given, org: false });
    else if (name) out.push({ family: name, given: "", org: true });
  }
  return out;
}

/** One work from Crossref (the "message" part of its answer). */
export function fromCrossref(message: unknown): Lookup | null {
  const m = obj(message);
  const rawTitle = plain(first(m.title));
  if (!rawTitle) return null;
  const subtitle = plain(first(m.subtitle));
  const title = subtitle && !rawTitle.toLowerCase().includes(subtitle.toLowerCase()) ? `${rawTitle}${/[:?!.]$/.test(rawTitle) ? " " : ": "}${subtitle}` : rawTitle;
  const crType = str(m.type);
  const container = plain(first(m["container-title"]));
  const type: SourceType = CROSSREF_TYPES[crType] ?? (container ? "journal" : "report");
  const notes = ["Filled in from Crossref."];
  if (crType === "posted-content") notes.push("This is a preprint. APA adds [Preprint] after the title; this tool can’t do that yet, so check the entry.");
  if (crType === "dissertation") notes.push("This is a thesis. APA has its own format for theses; check the entry.");
  if (crType === "proceedings-article") notes.push("This is a conference paper; it is set up like a chapter in the proceedings.");
  if (!CROSSREF_TYPES[crType]) notes.push("The kind of source couldn’t be told for sure. Check it.");
  const date = dateParts(m.issued) ?? dateParts(m["published-print"]) ?? dateParts(m["published-online"]) ?? dateParts(m.published);
  const institution = plain(first(arr(m.institution).map((i) => obj(i).name)));
  const patch: Patch = {
    type,
    authors: crossrefAuthors(m.author),
    editors: type === "chapter" ? crossrefAuthors(m.editor) : [],
    title,
    container: type === "journal" || type === "chapter" || type === "newspaper" ? container : "",
    volume: type === "journal" ? str(m.volume) : "",
    issue: type === "journal" ? str(m.issue) : "",
    pages: type === "journal" || type === "chapter" ? str(m.page) || str(m["article-number"]) : "",
    edition: type === "book" || type === "chapter" ? str(m["edition-number"]) : "",
    publisher: type === "journal" ? "" : institution || plain(m.publisher),
    doi: normalizeDoi(str(m.DOI)),
    year: date?.year ?? "",
    month: "",
    day: "",
  };
  if (!patch.authors?.length && type !== "journal") notes.push("Crossref lists no author. If an organisation wrote it, type its name as the author.");
  return { patch, notes };
}

/** The first few matches for a title search in Crossref ("items" of its answer). */
export function crossrefCandidates(items: unknown): Candidate[] {
  const out: Candidate[] = [];
  for (const raw of arr(items)) {
    const w = obj(raw);
    const title = plain(first(w.title));
    const doi = normalizeDoi(str(w.DOI));
    if (!title || !doi) continue;
    const people = crossrefAuthors(w.author);
    const names = people.slice(0, 3).map((a) => a.family);
    out.push({
      doi: doi.replace("https://doi.org/", ""),
      title,
      authors: names.join(", ") + (people.length > 3 ? " et al." : ""),
      year: dateParts(w.issued)?.year ?? "",
      container: plain(first(w["container-title"])),
    });
  }
  return out;
}

// ---------- DataCite (DOIs for reports, datasets and the like that are not in Crossref) ----------

export function fromDataCite(body: unknown): Lookup | null {
  const a = obj(obj(obj(body).data).attributes);
  const title = plain(first(arr(a.titles).map((t) => obj(t).title)));
  if (!title) return null;
  const authors: Author[] = [];
  for (const raw of arr(a.creators)) {
    const c = obj(raw);
    const family = plain(c.familyName);
    if (family && str(c.nameType) !== "Organizational") authors.push({ family, given: plain(c.givenName), org: false });
    else if (plain(c.name)) authors.push(str(c.nameType) === "Organizational" ? { family: plain(c.name), given: "", org: true } : personFromFull(plain(c.name)) ?? { family: plain(c.name), given: "", org: true });
  }
  const publisher = typeof a.publisher === "string" ? plain(a.publisher) : plain(obj(a.publisher).name);
  const general = str(obj(a.types).resourceTypeGeneral);
  const notes = ["Filled in from DataCite."];
  if (!["Report", "Text", "Book"].includes(general)) notes.push(`DataCite calls this a “${general || "work"}”. It is set up as a report; check it.`);
  return {
    patch: { type: general === "Book" ? "book" : "report", authors, title, publisher, doi: normalizeDoi(str(a.doi)), year: /^\d{4}$/.test(str(a.publicationYear)) ? str(a.publicationYear) : "", month: "", day: "" },
    notes,
  };
}

// ---------- books by ISBN ----------

function yearIn(text: string): string {
  const m = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(text);
  return m ? m[1] : "";
}

function joinTitle(title: string, subtitle: string): string {
  return subtitle && !title.toLowerCase().includes(subtitle.toLowerCase()) ? `${title}${/[:?!.]$/.test(title) ? " " : ": "}${subtitle}` : title;
}

/** Open Library's record for one ISBN. Its author names come in the order people say them, so they are worth a check. */
export function fromOpenLibrary(record: unknown): Lookup | null {
  const r = obj(record);
  const title = plain(r.title);
  if (!title) return null;
  const authors = arr(r.authors).map((a) => webAuthor(plain(obj(a).name))).filter((a): a is Author => !!a);
  return {
    patch: {
      type: "book", authors, title: joinTitle(title, plain(r.subtitle)),
      publisher: plain(obj(arr(r.publishers)[0]).name), year: yearIn(str(r.publish_date)), month: "", day: "",
    },
    notes: ["Filled in from Open Library.", "Author names were split into family and given names automatically. Check them."],
  };
}

export function fromGoogleBooks(body: unknown): Lookup | null {
  const v = obj(obj(arr(obj(body).items)[0]).volumeInfo);
  const title = plain(v.title);
  if (!title) return null;
  const authors = arr(v.authors).map((a) => webAuthor(plain(a))).filter((a): a is Author => !!a);
  return {
    patch: { type: "book", authors, title: joinTitle(title, plain(v.subtitle)), publisher: plain(v.publisher), year: yearIn(str(v.publishedDate)), month: "", day: "" },
    notes: ["Filled in from Google Books.", "Author names were split into family and given names automatically. Check them, and check the edition and year (this may be a later printing)."],
  };
}

// ---------- web pages ----------

type Meta = Record<string, string[]>;

function readAttrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s"'<>\/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const m of tag.slice(tag.indexOf(" ") + 1).matchAll(re)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

export function readMeta(html: string): Meta {
  const out: Meta = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const a = readAttrs(tag);
    const key = (a.name ?? a.property ?? a.itemprop ?? "").toLowerCase();
    if (!key || a.content === undefined) continue;
    const value = decodeEntities(a.content).replace(/\s+/g, " ").trim();
    if (value) (out[key] ??= []).push(value);
  }
  return out;
}

function readLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 4) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      out.push(o);
      if (o["@graph"]) walk(o["@graph"], depth + 1);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].trim()), 0); } catch { /* not valid JSON: skip it */ }
  }
  return out;
}

const typeList = (n: Record<string, unknown>): string => [...arr(n["@type"]), n["@type"]].filter((x): x is string => typeof x === "string").join(" ");
const ldName = (v: unknown): string[] => arr(Array.isArray(v) ? v : [v]).map((x) => (typeof x === "string" ? x : plain(obj(x).name))).filter(Boolean);

function hostLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function stripSiteName(title: string, site: string): string {
  if (!site) return title;
  for (const sep of [" | ", " - ", " – ", " — ", " :: ", " · ", " • "]) {
    const i = title.lastIndexOf(sep);
    if (i > 0) {
      const tail = norm(title.slice(i + sep.length));
      const s = norm(site);
      if (tail && s && (tail === s || s.includes(tail) || tail.includes(s))) return title.slice(0, i).trim();
    }
  }
  return title;
}

const DATE_KEYS = ["citation_publication_date", "citation_date", "citation_online_date", "article:published_time", "og:article:published_time", "datepublished", "date", "dc.date.issued", "dc.date", "dcterms.issued", "dcterms.created", "pubdate", "publish-date", "parsely-pub-date", "sailthru.date"];
const AUTHOR_KEYS = ["author", "dc.creator", "dcterms.creator", "parsely-author", "sailthru.author", "twitter:creator"];

/** What a web page says about itself (its meta tags and structured data). `url` is the address it was fetched from. */
export function fromHtml(html: string, url: string): Lookup {
  const meta = readMeta(html);
  const m = (k: string): string => meta[k]?.[0] ?? "";
  const ld = readLd(html);
  const article = ld.find((n) => /Article|Report|BlogPosting|ScholarlyArticle/.test(typeList(n))) ?? ld.find((n) => /WebPage/.test(typeList(n))) ?? {};
  const isNews = /NewsArticle|ReportageNewsArticle/.test(typeList(article));
  const journal = m("citation_journal_title");

  const publisherName = ldName(article.publisher)[0] ?? "";
  const site = m("og:site_name") || m("citation_publisher") || publisherName || hostLabel(url);
  const titleTag = plain((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) ?? [])[1] ?? "");
  const rawTitle = m("citation_title") || plain(article.headline) || m("og:title") || m("twitter:title") || titleTag;
  const title = stripSiteName(plain(rawTitle), site);

  let authors: Author[] = (meta["citation_author"] ?? []).map((n) => personFromFull(n)).filter((a): a is Author => !!a);
  if (!authors.length) authors = ldName(article.author).flatMap((n) => splitByline(n));
  if (!authors.length) for (const k of AUTHOR_KEYS) { const v = m(k); if (v && !/^https?:|^@/.test(v)) { authors = splitByline(v); if (authors.length) break; } }

  let date = null as ReturnType<typeof parseDate>;
  for (const k of DATE_KEYS) { const v = m(k); if (v) { date = parseDate(v); if (date) break; } }
  if (!date && typeof article.datePublished === "string") date = parseDate(article.datePublished);

  const notes = ["Read from the web page. Web pages are not always clear about the author and date, so check each field."];
  const type: SourceType = journal ? "journal" : isNews ? "news" : "website";
  const patch: Patch = { type, title, authors, url, year: date?.year ?? "", month: date?.month ?? "", day: date?.day ?? "" };

  if (type === "journal") {
    patch.container = journal;
    patch.volume = m("citation_volume");
    patch.issue = m("citation_issue");
    const f = m("citation_firstpage");
    const l = m("citation_lastpage");
    patch.pages = f && l ? `${f}-${l}` : f;
    patch.doi = normalizeDoi(m("citation_doi") || m("dc.identifier"));
    patch.month = "";
    patch.day = "";
  } else {
    patch.site = site;
    if (type === "news") notes.push("This looks like a news article. If it is from a newspaper such as The Guardian or The New York Times, change the kind to “Newspaper article”.");
    if (!authors.length && type === "website") {
      patch.authors = [{ family: site, given: "", org: true }];
      notes.push(`No person is named as author, so the website’s organisation (${site}) is used as the author, as APA does. If a different organisation wrote the page, change it.`);
    } else if (!authors.length) notes.push("No author was found. APA then starts with the title.");
  }
  if (!date) notes.push("No date was found. It will show as n.d. unless you add one.");
  if (!title) notes.push("The page has no clear title. Type it in.");
  return { patch, notes };
}

/** What to fill in for a link that is a PDF (the details can't be read from it here). */
export function fromPdfLink(url: string): Lookup {
  const file = decodeURIComponent(url.split("?")[0].split("/").filter(Boolean).pop() ?? "").replace(/\.pdf$/i, "").replace(/[-_+]+/g, " ").trim();
  return {
    patch: { type: "agency", url, title: file.length > 6 ? sentenceCase(file) : "" },
    notes: ["This link is a PDF, and a PDF’s details can’t be read automatically. The web address is filled in; add the author, year and title from the report’s cover page."],
  };
}

/** Joins what a web page said with what Crossref says about the same article: Crossref wins where it has an answer. */
export function mergeLookups(page: Lookup, better: Lookup): Lookup {
  const patch: Patch = { ...page.patch };
  for (const [k, v] of Object.entries(better.patch) as [keyof Patch, unknown][]) {
    const empty = v === "" || v === undefined || (Array.isArray(v) && v.length === 0);
    if (!empty) (patch as Record<string, unknown>)[k] = v;
  }
  return { patch, notes: [...better.notes, ...page.notes.slice(1)] };
}
