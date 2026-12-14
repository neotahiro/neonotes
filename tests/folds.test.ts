import { test } from "node:test";
import assert from "node:assert/strict";
import { blockAt, foldables, foldsHiding, headingKeys, hiddenBlocks, pruneKeys, sectionEnd, topBlocks, type FoldDocLike, type FoldNodeLike } from "../src/lib/editor/folds.ts";
import { loadFolds, saveFolds } from "../src/lib/editor/foldStore.ts";

const h = (level: number, text: string): FoldNodeLike => ({ type: { name: "heading" }, attrs: { level }, textContent: text, nodeSize: text.length + 2 });
const p = (text: string): FoldNodeLike => ({ type: { name: "paragraph" }, attrs: {}, textContent: text, nodeSize: text.length + 2 });
const doc = (nodes: FoldNodeLike[]): FoldDocLike => ({
  forEach(cb) { let off = 0; for (const n of nodes) { cb(n, off); off += n.nodeSize; } },
});

// 0:p 1:H1 A 2:p 3:H2 B 4:p 5:H2 C 6:p 7:H1 D 8:p
const nodes = [p("intro"), h(1, "A"), p("a"), h(2, "B"), p("b"), h(2, "C"), p("c"), h(1, "D"), p("d")];
const blocks = topBlocks(doc(nodes));

test("sections end at the next heading of the same or higher level", () => {
  assert.equal(sectionEnd(blocks, 1), 7);
  assert.equal(sectionEnd(blocks, 3), 5);
  assert.equal(sectionEnd(blocks, 5), 7);
  assert.equal(sectionEnd(blocks, 7), 9);
});

test("keys tell same-named headings apart", () => {
  const b = topBlocks(doc([h(2, "Notes"), p("x"), h(2, "Notes"), p("y")]));
  assert.deepEqual(headingKeys(b), ["2:Notes:0", null, "2:Notes:1", null]);
});

test("foldables skip headings with nothing under them", () => {
  const b = topBlocks(doc([h(1, "Empty"), h(1, "Full"), p("x")]));
  assert.deepEqual(foldables(b, new Set()).map((f) => f.key), ["1:Full:0"]);
});

test("hidden blocks, including nested folds", () => {
  const hid = hiddenBlocks(blocks, new Set(["2:B:0"]));
  assert.deepEqual([...hid.keys()], [4]);
  const all = hiddenBlocks(blocks, new Set(["1:A:0", "2:B:0"]));
  assert.deepEqual([...all.keys()].sort(), [2, 3, 4, 5, 6]);
});

test("which folds hide a position", () => {
  const folded = new Set(["1:A:0", "2:B:0"]);
  const inB = blocks[4].from + 2;
  assert.deepEqual(foldsHiding(blocks, folded, inB).sort(), ["1:A:0", "2:B:0"]);
  assert.deepEqual(foldsHiding(blocks, folded, blocks[0].from + 1), []);
  assert.deepEqual(foldsHiding(blocks, folded, blocks[1].from + 1), []); // inside a folded heading itself is visible
  assert.equal(blockAt(blocks, 0), 0);
});

test("prune forgets headings that are gone", () => {
  assert.deepEqual(pruneKeys(blocks, new Set(["1:A:0", "1:Gone:0", "2:B:0"])), ["1:A:0", "2:B:0"]);
});

test("fold store remembers per note", () => {
  const mem: Record<string, string> = {};
  const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
  assert.deepEqual(loadFolds("n1", storage), []);
  saveFolds("n1", ["1:A:0"], storage);
  saveFolds("n2", ["2:B:0"], storage);
  assert.deepEqual(loadFolds("n1", storage), ["1:A:0"]);
  saveFolds("n1", [], storage);
  assert.deepEqual(loadFolds("n1", storage), []);
  assert.deepEqual(loadFolds("n2", storage), ["2:B:0"]);
  mem["noenotes-folds"] = "not json";
  assert.deepEqual(loadFolds("n2", storage), []);
});
