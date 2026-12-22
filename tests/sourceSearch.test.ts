import { test } from "node:test";
import assert from "node:assert/strict";
import { filterSources } from "../src/lib/citations/search.ts";
import { blankSource, parseAuthors, type Source } from "../src/lib/citations/source.ts";

let n = 0;
const src = (authors: string, year: string, title: string, extra: Partial<Source> = {}): Source =>
  ({ ...blankSource(`q${++n}`, "journal", 1), authors: parseAuthors(authors), year, title, ...extra });

test("the @ menu finds sources by author, year, title or short name", () => {
  const rieger = src("Rieger, Anna", "2021", "Memory and sleep");
  const smith = src("Smith, Jane\nRieger, Paul", "2019", "Sleep in teenagers");
  const who = src("World Health Organization", "2020", "Sleep guidance", { abbr: "WHO" });
  const berg = src("Van der Berg, Tom", "2018", "Dutch sleep habits");
  const all = [smith, rieger, who, berg];
  assert.deepEqual(filterSources(all, "").map((s) => s.id), all.map((s) => s.id));
  // an author's surname beats a second author
  assert.deepEqual(filterSources(all, "rie").map((s) => s.id), [rieger.id, smith.id]);
  assert.deepEqual(filterSources(all, "RIEGER").map((s) => s.id), [rieger.id, smith.id]);
  assert.deepEqual(filterSources(all, "2020").map((s) => s.id), [who.id]);
  assert.deepEqual(filterSources(all, "teenagers").map((s) => s.id), [smith.id]);
  assert.deepEqual(filterSources(all, "who").map((s) => s.id), [who.id]);
  assert.deepEqual(filterSources(all, "berg").map((s) => s.id), [berg.id]);
  assert.deepEqual(filterSources(all, "zzz"), []);
  // every word has to match
  assert.deepEqual(filterSources(all, "rieger 2019").map((s) => s.id), [smith.id]);
  // a limit
  assert.equal(filterSources(all, "", 2).length, 2);
});

test("accents are ignored", () => {
  const a = src("Müller, Eva", "2020", "Café culture");
  assert.deepEqual(filterSources([a], "muller").length, 1);
  assert.deepEqual(filterSources([a], "cafe").length, 1);
});
