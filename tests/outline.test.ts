import { test } from "node:test";
import assert from "node:assert/strict";
import { collectHeadings, currentHeading, indentSteps, sameHeadings, type OutlineNodeLike } from "../src/lib/editor/outline.ts";

const n = (name: string, text = "", attrs: Record<string, unknown> = {}, kids: [OutlineNodeLike, number][] = []): OutlineNodeLike => ({
  type: { name }, attrs, textContent: text,
  descendants(cb) { for (const [k, pos] of kids) { if (cb(k, pos) !== false) k.descendants((c, p) => cb(c, p + pos + 1)); } },
});

const doc = n("doc", "", {}, [
  [n("heading", "Intro", { level: 1 }), 0],
  [n("paragraph", "text"), 8],
  [n("heading", "  Method \n part ", { level: 2 }), 14],
  [n("heading", "", { level: 2 }), 30], // empty: skipped
  [n("blockquote", "", {}, [[n("heading", "Nested", { level: 3 }), 0]]), 34],
  [n("heading", "Deep", { level: 9 }), 50], // out-of-range level is clamped
]);

test("collects headings with cleaned text, clamped levels and positions", () => {
  const h = collectHeadings(doc);
  assert.deepEqual(h.map((x) => [x.level, x.text]), [[1, "Intro"], [2, "Method part"], [3, "Nested"], [4, "Deep"]]);
  assert.equal(h[0].pos, 0);
  assert.equal(h[1].pos, 14);
});

test("current heading follows the cursor", () => {
  const h = collectHeadings(doc);
  assert.equal(currentHeading(h, 0), 0);
  assert.equal(currentHeading(h, 20), 1);
  assert.equal(currentHeading(h, 1000), h.length - 1);
  assert.equal(currentHeading([{ level: 1, text: "x", pos: 10 }], 3), -1);
});

test("indent steps: skipped levels do not over-indent; smallest level sits at the edge", () => {
  const mk = (levels: number[]) => levels.map((level, i) => ({ level, text: "t", pos: i }));
  assert.deepEqual(indentSteps(mk([1, 2, 3, 2, 1])), [0, 1, 2, 1, 0]);
  assert.deepEqual(indentSteps(mk([1, 3, 3])), [0, 1, 1]);
  assert.deepEqual(indentSteps(mk([2, 3, 2])), [0, 1, 0]);
});

test("sameHeadings", () => {
  const a = collectHeadings(doc);
  assert.ok(sameHeadings(a, collectHeadings(doc)));
  assert.ok(!sameHeadings(a, a.slice(1)));
});
