import assert from "node:assert/strict";
import { test } from "node:test";
import { SLASH_ITEMS, filterSlash } from "../src/lib/editor/slashItems";

const ids = (q: string, o = {}) => filterSlash(q, o).map((i) => i.id);

test("an empty query shows everything, in order", () => {
  assert.equal(filterSlash("").length, SLASH_ITEMS.length);
  assert.equal(ids("")[0], "h1");
});

test("typing narrows by the start of a name, ignoring capitals", () => {
  assert.deepEqual(ids("head"), ["h1", "h2", "h3"]);
  assert.deepEqual(ids("TAB"), ["table"]);
  assert.equal(ids("bul")[0], "bullet");
});

test("other words people use find the item", () => {
  assert.equal(ids("todo")[0], "checklist");
  assert.equal(ids("hr")[0], "divider");
  assert.equal(ids("photo")[0], "picture");
  assert.equal(ids("h2")[0], "h2");
  assert.ok(ids("list").includes("bullet") && ids("list").includes("numbered") && ids("list").includes("checklist"));
});

test("a name match ranks above a keyword match", () => {
  // "list" starts "List" words in the names; "check" starts Checklist's keyword and name word differently
  assert.equal(ids("quote")[0], "quote");
  assert.equal(ids("code")[0], "code");
  assert.equal(ids("link")[0], "notelink");
});

test("no match gives an empty list, so the menu can hide", () => {
  assert.deepEqual(ids("zzzz"), []);
});

test("there is no Table item inside a table", () => {
  assert.ok(ids("").includes("table"));
  assert.ok(!ids("", { inTable: true }).includes("table"));
  assert.deepEqual(ids("tab", { inTable: true }), []);
});

test("every item has a name, a hint and a unique id", () => {
  assert.equal(new Set(SLASH_ITEMS.map((i) => i.id)).size, SLASH_ITEMS.length);
  for (const i of SLASH_ITEMS) assert.ok(i.label && i.hint, i.id);
});
