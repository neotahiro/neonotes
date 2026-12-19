import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authorsToText, blankSource, cleanUrl, emptyLibrary, liveSources, mergeLibrary, normalizeDoi, parseAuthors, removeSource, sameLibrary,
  sanitizeLibrary, saveSource, type Source,
} from "../src/lib/citations/source.ts";

const base = (id: string, over: Partial<Source> = {}): Source => ({ ...blankSource(id, "book", 1000), title: "Hills", ...over });

test("doi in any spelling", () => {
  for (const x of ["10.1000/abc.1", "doi:10.1000/abc.1", "DOI: 10.1000/abc.1", "https://doi.org/10.1000/abc.1", "http://dx.doi.org/10.1000/abc.1"]) {
    assert.equal(normalizeDoi(x), "https://doi.org/10.1000/abc.1", x);
  }
  assert.equal(normalizeDoi("hello"), "");
  assert.equal(normalizeDoi("10.1/x"), "");
});

test("only web addresses are kept", () => {
  assert.equal(cleanUrl(" https://example.org/a?b=1 "), "https://example.org/a?b=1");
  assert.equal(cleanUrl("javascript:alert(1)"), "");
  assert.equal(cleanUrl("example.org"), "");
  assert.equal(cleanUrl("https://exa mple.org"), "");
});

test("authors: lines, semicolons, organisations, round trip", () => {
  const list = parseAuthors("Smith, Jane A.\nLee, Kim; World Health Organization\n\n & Rai, Sita");
  assert.deepEqual(list.map((a) => [a.family, a.given, a.org]), [["Smith", "Jane A.", false], ["Lee", "Kim", false], ["World Health Organization", "", true], ["Rai", "Sita", false]]);
  assert.deepEqual(parseAuthors(authorsToText(list)), list);
});

test("saving: adds, edits, ignores no-ops and untitled sources", () => {
  let lib = saveSource(emptyLibrary(), base("one"), 2000);
  assert.equal(liveSources(lib).length, 1);
  assert.equal(lib.items.one.t, 2000);
  assert.equal(saveSource(lib, base("one"), 3000), lib); // nothing changed
  const edited = saveSource(lib, base("one", { title: "Valleys" }), 2000);
  assert.equal(edited.items.one.title, "Valleys");
  assert.ok(edited.items.one.t > 2000); // always later than what it replaced
  assert.equal(saveSource(lib, base("two", { title: "  " }), 3000), lib);
});

test("saving cleans the source", () => {
  const lib = saveSource(emptyLibrary(), base("one", { doi: "doi:10.1000/x1", url: "javascript:1", year: "20x1", month: "13", day: "5", retrieved: "yesterday" }), 2000);
  const s = lib.items.one;
  assert.equal(s.doi, "https://doi.org/10.1000/x1");
  assert.equal(s.url, "");
  assert.equal(s.year, "");
  assert.equal(s.month, "");
  assert.equal(s.day, "");
  assert.equal(s.retrieved, "");
});

test("removal travels; the newer change wins; merge is symmetric", () => {
  const a = saveSource(saveSource(emptyLibrary(), base("one"), 1000), base("two", { title: "Rivers" }), 1000);
  const b = removeSource(a, "two", 2000); // device B removed "two"
  const c = saveSource(a, base("one", { title: "Hills, revised" }), 1500); // device A edited "one"
  const m = mergeLibrary(b, c);
  assert.deepEqual(liveSources(m).map((s) => s.id), ["one"]);
  assert.equal(m.items.one.title, "Hills, revised");
  assert.ok(sameLibrary(m, mergeLibrary(c, b)));
  const afterEdit = saveSource(b, base("two", { title: "Rivers again" }), 3000); // a removed source can be saved again
  assert.equal(liveSources(afterEdit).length, 2);
});

test("sanitize drops bad entries and old removals", () => {
  const now = 10 * 365 * 24 * 3600 * 1000;
  const lib = sanitizeLibrary({
    v: 1,
    items: {
      good: { ...base("good"), t: now },
      "bad id!": { ...base("x"), t: now },
      notype: { ...base("notype"), type: "podcast", t: now },
      oldgone: { ...base("oldgone"), gone: true, t: 5 },
      notime: { ...base("notime"), t: "soon" },
    },
  }, now);
  assert.deepEqual(Object.keys(lib.items), ["good"]);
  assert.deepEqual(sanitizeLibrary("nonsense"), emptyLibrary());
});

test("control characters and huge text are trimmed", () => {
  const lib = saveSource(emptyLibrary(), base("one", { title: "A\u0000\nB " + "x".repeat(2000) }), 2000);
  assert.ok(lib.items.one.title.startsWith("A B xxx"));
  assert.ok(lib.items.one.title.length <= 600);
});
