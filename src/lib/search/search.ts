import { readSettings } from "../editor/noteSettings";
import { decodeEntities } from "../export/htmlTree";
import { descendantIds } from "../tree";
import type { WorkspaceNode } from "../types";

/**
 * Search across every note. Pure code (no browser, no editor), so it can be tested on its own.
 * A note is turned into a small "search record" once; searching then only looks at those records.
 */

export interface SearchRecord {
  id: string;
  title: string;
  /** "Folder / Subfolder", empty for a note at the top level. */
  path: string;
  /** Ids of the folders above this note, nearest first. */
  folderIds: string[];
  tags: string[];
  /** The note's words, with line breaks turned into spaces. Includes footnotes. */
  text: string;
  comments: string[];
  /** Picture captions and descriptions. */
  pictures: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

const BLOCK_END = /<\/(?:p|h[1-6]|li|tr|td|th|blockquote|pre|figcaption|div)>|<br\s*\/?>|<hr\s*\/?>/gi;

/** The words of the replies stored in a comment's data-replies attribute. */
const replyTexts = (json: string): string[] => {
  try {
    const list: unknown = JSON.parse(json);
    return Array.isArray(list) ? list.map((r) => (r && typeof r === "object" && typeof (r as { text?: unknown }).text === "string" ? (r as { text: string }).text.trim() : "")).filter(Boolean) : [];
  } catch { return []; }
};

const attrAll = (html: string, name: string): string[] => {
  const out: string[] = [];
  const re = new RegExp(`\\s${name}="([^"]*)"`, "g");
  for (const m of html.matchAll(re)) {
    const v = decodeEntities(m[1]).trim();
    if (v) out.push(v);
  }
  return out;
};

/** The words of a saved note as plain text. Anything in a tag (including hidden settings) is left out. */
export function plainText(content: string): string {
  const { markerLength } = readSettings(content);
  const body = markerLength ? content.slice(markerLength) : content;
  return decodeEntities(body.replace(BLOCK_END, " ").replace(/<[^>]*>/g, "")).replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

export function makeRecord(node: WorkspaceNode, byId: Map<string, WorkspaceNode>): SearchRecord {
  const folders: WorkspaceNode[] = [];
  for (let p = node.parentId ? byId.get(node.parentId) : undefined; p && folders.length < 20; p = p.parentId ? byId.get(p.parentId) : undefined) {
    folders.push(p);
  }
  const { settings, markerLength } = readSettings(node.content);
  const body = markerLength ? node.content.slice(markerLength) : node.content;
  const notes = attrAll(body, "data-footnote");
  const figures = [...body.matchAll(/<figure\b[^>]*data-note-image[\s\S]*?<\/figure>/g)].map((m) => m[0]);
  const pictures = figures.flatMap((f) => [...attrAll(f, "alt"), ...[...f.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)].map((m) => decodeEntities(m[1].replace(/<[^>]*>/g, "")).trim())]).filter(Boolean);
  return {
    id: node.id,
    title: node.name || "Untitled",
    path: folders.map((f) => f.name || "Untitled").reverse().join(" / "),
    folderIds: folders.map((f) => f.id),
    tags: settings.tags,
    text: [plainText(node.content), ...notes].join(" ").trim(),
    comments: [...attrAll(body, "data-comment"), ...attrAll(body, "data-replies").flatMap(replyTexts)],
    pictures,
    pinned: !!node.pinned,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
}

/** Records for every note. `cache` keeps the work from earlier calls for notes that have not changed. */
export function buildRecords(nodes: WorkspaceNode[], cache?: Map<string, { key: string; record: SearchRecord }>): SearchRecord[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: SearchRecord[] = [];
  for (const n of nodes) {
    if (n.kind !== "doc") continue;
    // The folder names are part of a record, so they are part of the cache key too.
    const path = [...(function* () { for (let p = n.parentId ? byId.get(n.parentId) : undefined, i = 0; p && i < 20; p = p.parentId ? byId.get(p.parentId) : undefined, i++) yield `${p.id}:${p.name}`; })()].join("|");
    const key = `${n.updatedAt}|${n.name}|${n.content.length}|${n.pinned ? 1 : 0}|${path}`;
    const hit = cache?.get(n.id);
    if (hit && hit.key === key) { out.push(hit.record); continue; }
    const record = makeRecord(n, byId);
    cache?.set(n.id, { key, record });
    out.push(record);
  }
  return out;
}

export type MatchPlace = "title" | "tag" | "folder" | "text" | "comment" | "picture";
export type Modified = "any" | "day" | "week" | "month" | "year";

export interface SearchFilters {
  /** Only notes in this folder or any folder inside it. */
  folderId: string | null;
  tag: string | null;
  modified: Modified;
  pinnedOnly: boolean;
}

export const NO_FILTERS: SearchFilters = { folderId: null, tag: null, modified: "any", pinnedOnly: false };

export interface SearchHit {
  record: SearchRecord;
  score: number;
  places: MatchPlace[];
  /** A short piece of text around the first match, with the matched parts marked. */
  snippet: { text: string; marks: [number, number][] };
}

const DAY = 86_400_000;
const WINDOW: Record<Exclude<Modified, "any">, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY };

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase();

/** "apa \"hanging indent\" notes" becomes ["apa", "hanging indent", "notes"]. */
export function parseQuery(query: string): string[] {
  const terms: string[] = [];
  for (const m of query.matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = fold((m[1] ?? m[2]).trim());
    if (t) terms.push(t);
  }
  return [...new Set(terms)].slice(0, 8);
}

function findAll(haystack: string, needle: string, limit = 50): number[] {
  const out: number[] = [];
  for (let i = haystack.indexOf(needle); i !== -1 && out.length < limit; i = haystack.indexOf(needle, i + needle.length)) out.push(i);
  return out;
}

const SNIP_BEFORE = 50;
const SNIP_AFTER = 110;

function makeSnippet(source: string, terms: string[], first: number): SearchHit["snippet"] {
  let start = Math.max(0, first - SNIP_BEFORE);
  if (start > 0) { const sp = source.indexOf(" ", start); if (sp !== -1 && sp < first) start = sp + 1; }
  const end = Math.min(source.length, first + SNIP_AFTER);
  const piece = source.slice(start, end);
  const lower = fold(piece);
  const marks: [number, number][] = [];
  const prefix = start > 0 ? "… " : "";
  // Folding can change lengths for a few characters; only mark when the two strings line up.
  if (lower.length === piece.length) {
    for (const t of terms) for (const i of findAll(lower, t)) marks.push([i + prefix.length, i + prefix.length + t.length]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const m of marks) {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  }
  return { text: prefix + piece + (end < source.length ? " …" : ""), marks: merged };
}

/** Finds notes. With no words typed, the filters alone pick the notes (newest first). */
export function searchNotes(
  records: SearchRecord[],
  nodes: WorkspaceNode[],
  query: string,
  filters: SearchFilters = NO_FILTERS,
  now: number = Date.now(),
  limit = 60,
): SearchHit[] {
  const terms = parseQuery(query);
  const inside = filters.folderId ? descendantIds(nodes, filters.folderId) : null;
  const wantedTag = filters.tag ? fold(filters.tag) : null;
  const hits: SearchHit[] = [];

  for (const r of records) {
    if (inside && !r.folderIds.some((id) => id === filters.folderId || inside.has(id))) continue;
    if (wantedTag && !r.tags.some((t) => fold(t) === wantedTag)) continue;
    if (filters.pinnedOnly && !r.pinned) continue;
    if (filters.modified !== "any" && now - r.updatedAt > WINDOW[filters.modified]) continue;

    const title = fold(r.title);
    const path = fold(r.path);
    const text = fold(r.text);
    const tags = r.tags.map(fold);
    const comments = r.comments.map(fold);
    const pictures = r.pictures.map(fold);

    let score = 0;
    const places = new Set<MatchPlace>();
    let ok = true;
    let firstText = -1;
    let textTerms = 0;
    for (const t of terms) {
      let found = false;
      if (title.includes(t)) { score += title === t ? 30 : title.startsWith(t) ? 16 : 10; places.add("title"); found = true; }
      if (tags.some((x) => x.includes(t))) { score += 6; places.add("tag"); found = true; }
      if (path.includes(t)) { score += 3; places.add("folder"); found = true; }
      const at = text.indexOf(t);
      if (at !== -1) {
        score += 1 + Math.min(4, findAll(text, t, 5).length - 1) * 0.5;
        places.add("text"); found = true; textTerms++;
        if (firstText === -1 || at < firstText) firstText = at;
      }
      if (comments.some((x) => x.includes(t))) { score += 3; places.add("comment"); found = true; }
      if (pictures.some((x) => x.includes(t))) { score += 2; places.add("picture"); found = true; }
      if (!found) { ok = false; break; }
    }
    if (!ok) continue;

    // Newer notes win ties, and a little more when something was just edited.
    score += Math.max(0, 1 - (now - r.updatedAt) / (365 * DAY));

    let snippet: SearchHit["snippet"];
    if (firstText !== -1 && textTerms > 0) snippet = makeSnippet(r.text, terms, firstText);
    else {
      const comment = terms.length ? r.comments.find((c) => terms.some((t) => fold(c).includes(t))) : undefined;
      const caption = terms.length ? r.pictures.find((c) => terms.some((t) => fold(c).includes(t))) : undefined;
      const source = comment ?? caption ?? r.text;
      const i = comment || caption ? Math.max(0, fold(source).indexOf(terms.find((t) => fold(source).includes(t)) ?? "")) : 0;
      snippet = makeSnippet(source, terms, i);
    }
    hits.push({ record: r, score, places: [...places], snippet });
  }
  hits.sort((a, b) => b.score - a.score || b.record.updatedAt - a.record.updatedAt || a.record.title.localeCompare(b.record.title));
  return hits.slice(0, limit);
}

/** Every tag in use, for the filter (capital letters ignored; the first spelling is shown). */
export function tagsOf(records: SearchRecord[]): string[] {
  const seen = new Map<string, string>();
  for (const r of records) for (const t of r.tags) if (!seen.has(fold(t))) seen.set(fold(t), t);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
