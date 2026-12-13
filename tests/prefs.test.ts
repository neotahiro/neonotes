import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_FILTERS } from "../src/lib/search/search.ts";
import { addSearch, emptyPrefs, liveSearches, mergePrefs, personalWords, removeSearch, sanitizePrefs, samePrefs, withPersonalWords, isPlainSearch } from "../src/lib/prefs/prefs.ts";

test("words: add, remove, sorted", () => {
  let p = withPersonalWords(emptyPrefs(), ["zeta", "alpha"], 1000);
  assert.deepEqual(personalWords(p), ["alpha", "zeta"]);
  p = withPersonalWords(p, ["alpha"], 2000);
  assert.deepEqual(personalWords(p), ["alpha"]);
  assert.equal(p.words.zeta.on, false);
  assert.equal(withPersonalWords(p, ["alpha"], 3000), p);
});

test("merge: newer change wins, removal travels", () => {
  const a = withPersonalWords(emptyPrefs(), ["one", "two"], 1000);
  const b = withPersonalWords(a, ["one"], 2000); // device B removed "two"
  const c = withPersonalWords(a, ["one", "two", "three"], 1500); // device A added "three" earlier than the removal
  const m = mergePrefs(b, c);
  assert.deepEqual(personalWords(m), ["one", "three"]);
  assert.ok(samePrefs(m, mergePrefs(c, b)));
});

test("legacy words lose to a real removal", () => {
  const legacy = withPersonalWords(emptyPrefs(), ["old"], 1);
  const removed = withPersonalWords(legacy, [], 5000);
  assert.deepEqual(personalWords(mergePrefs(legacy, removed)), []);
});

test("saved searches: add, remove, merge", () => {
  let a = addSearch(emptyPrefs(), "s1", "Drafts", "draft", { ...NO_FILTERS, tag: "work" }, 100);
  a = addSearch(a, "s2", "", "hello", NO_FILTERS, 200);
  assert.deepEqual(liveSearches(a).map((s) => s.name), ["Drafts", "hello"]);
  const b = removeSearch(a, "s1", 300);
  const m = mergePrefs(a, b);
  assert.deepEqual(liveSearches(m).map((s) => s.id), ["s2"]);
  assert.ok(m.searches.s1.gone);
});

test("sanitize drops junk and clamps", () => {
  const p = sanitizePrefs({
    words: { good: { on: true, t: 5 }, "bad word": { on: true, t: 5 }, x: { on: "yes", t: 5 }, y: null },
    searches: { ok: { name: "N", query: "q", t: 3, filters: { modified: "decade", folderId: "../x", tag: "t", pinnedOnly: true } }, "bad id!": { name: "a", query: "b", t: 1 }, nope: { name: 5, query: "b", t: 1 } },
  }, 10);
  assert.deepEqual(Object.keys(p.words), ["good"]);
  assert.deepEqual(Object.keys(p.searches), ["ok"]);
  assert.equal(p.searches.ok.filters.modified, "any");
  assert.equal(p.searches.ok.filters.folderId, null);
  assert.equal(p.searches.ok.filters.pinnedOnly, true);
  assert.deepEqual(sanitizePrefs("x"), emptyPrefs());
});

test("old removals are forgotten", () => {
  const now = 400 * 24 * 3600 * 1000;
  const p = sanitizePrefs({ words: { gone: { on: false, t: 10 }, kept: { on: true, t: 10 } } }, now);
  assert.deepEqual(Object.keys(p.words), ["kept"]);
});

test("isPlainSearch", () => {
  assert.ok(isPlainSearch("  ", NO_FILTERS));
  assert.ok(!isPlainSearch("a", NO_FILTERS));
  assert.ok(!isPlainSearch("", { ...NO_FILTERS, pinnedOnly: true }));
});
