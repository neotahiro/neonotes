import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRecords, parseQuery, plainText, searchNotes, tagsOf, NO_FILTERS } from "../src/lib/search/search.ts";
import type { WorkspaceNode } from "../src/lib/types.ts";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const node = (id: string, kind: "doc" | "folder", name: string, parentId: string | null, content = "", extra: Partial<WorkspaceNode> = {}): WorkspaceNode => ({
  id, kind, name, parentId, favorite: false, content, createdAt: NOW - 100 * DAY, updatedAt: NOW - DAY, ...extra,
});
const settings = (tags: string[]) => `<!--neonotes:${JSON.stringify({ tags })}-->`;

const nodes: WorkspaceNode[] = [
  node("f1", "folder", "Research", null),
  node("f2", "folder", "APA papers", "f1"),
  node("d1", "doc", "Hanging indent guide", "f2", `${settings(["apa", "style"])}<p>Use a hanging indent for the <strong>reference</strong> list.</p><p>Second line &amp; more</p>`),
  node("d2", "doc", "Grocery list", null, "<p>milk</p><p>eggs</p>", { updatedAt: NOW - 400 * DAY, pinned: true }),
  node("d3", "doc", "Journal", "f1", `<p>Today I wrote about <span data-comment-id="c1" data-comment="check the indent rule">indent</span> rules.</p><sup data-footnote-id="a" data-footnote="See Smith 2020"></sup><figure data-note-image="${"a".repeat(32)}"><img alt="Chart of sales"><figcaption>Quarterly sales</figcaption></figure>`, { updatedAt: NOW - 3 * DAY }),
];
const records = buildRecords(nodes);
const find = (q: string, f = NO_FILTERS) => searchNotes(records, nodes, q, f, NOW);

test("plain text drops tags, settings and decodes entities", () => {
  assert.equal(plainText(`${settings(["x"])}<p>a &amp; b</p><p>c</p>`), "a & b c");
});

test("records carry path, tags, comments, pictures, footnotes", () => {
  const d1 = records.find((r) => r.id === "d1")!;
  assert.equal(d1.path, "Research / APA papers");
  assert.deepEqual(d1.tags, ["apa", "style"]);
  const d3 = records.find((r) => r.id === "d3")!;
  assert.deepEqual(d3.comments, ["check the indent rule"]);
  assert.ok(d3.pictures.includes("Chart of sales") && d3.pictures.includes("Quarterly sales"));
  assert.ok(d3.text.includes("See Smith 2020"));
});

test("query parsing: words, quoted phrases, case", () => {
  assert.deepEqual(parseQuery('APA "Hanging Indent" apa'), ["apa", "hanging indent"]);
});

test("title beats text; every word must match somewhere", () => {
  const r = find("indent");
  assert.equal(r[0].record.id, "d1");
  assert.deepEqual(r.map((h) => h.record.id).sort(), ["d1", "d3"]);
  assert.deepEqual(find("indent milk"), []);
  assert.deepEqual(find("hanging reference").map((h) => h.record.id), ["d1"]);
});

test("matches tags, folder names, comments, picture text", () => {
  assert.deepEqual(find("style")[0].places, ["tag"]);
  assert.ok(find("apa papers").some((h) => h.record.id === "d1" && h.places.includes("folder")));
  assert.deepEqual(find('"check the indent"')[0].places.sort(), ["comment"]);
  assert.ok(find("chart of sales")[0].places.includes("picture"));
  assert.ok(find("Quarterly")[0].snippet.text.includes("Quarterly"));
});

test("snippet marks the matched words", () => {
  const h = find("reference")[0];
  const [a, b] = h.snippet.marks[0];
  assert.equal(h.snippet.text.slice(a, b), "reference");
});

test("filters: folder (with subfolders), tag, pinned, modified", () => {
  assert.deepEqual(find("", { ...NO_FILTERS, folderId: "f1" }).map((h) => h.record.id).sort(), ["d1", "d3"]);
  assert.deepEqual(find("", { ...NO_FILTERS, folderId: "f2" }).map((h) => h.record.id), ["d1"]);
  assert.deepEqual(find("", { ...NO_FILTERS, tag: "APA" }).map((h) => h.record.id), ["d1"]);
  assert.deepEqual(find("", { ...NO_FILTERS, pinnedOnly: true }).map((h) => h.record.id), ["d2"]);
  assert.deepEqual(find("", { ...NO_FILTERS, modified: "week" }).map((h) => h.record.id).sort(), ["d1", "d3"]);
  assert.equal(find("", NO_FILTERS)[0].record.id, "d1"); // newest first when nothing is typed
});

test("works for non-Latin text and tag list", () => {
  const n = [...nodes, node("d4", "doc", "नेपाली नोट", null, "<p>मेरो पहिलो नोट</p>")];
  const rec = buildRecords(n);
  assert.deepEqual(searchNotes(rec, n, "पहिलो", NO_FILTERS, NOW).map((h) => h.record.id), ["d4"]);
  assert.deepEqual(tagsOf(rec), ["apa", "style"]);
});

test("cache reuses unchanged records", () => {
  const cache = new Map();
  const a = buildRecords(nodes, cache);
  const b = buildRecords(nodes, cache);
  assert.equal(a[0], b[0]);
  const changed = nodes.map((n) => (n.id === "d2" ? { ...n, name: "Shopping", updatedAt: n.updatedAt + 1 } : n));
  assert.equal(buildRecords(changed, cache).find((r) => r.id === "d2")!.title, "Shopping");
});
