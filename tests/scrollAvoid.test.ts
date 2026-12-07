import assert from "node:assert/strict";
import { test } from "node:test";
import { CARET_GAP, DEFAULT_MARGIN, applyCovered, makeMargin, makeThreshold, typewriterDelta } from "../src/lib/editor/scrollAvoid";

test("covering the bottom makes the editor scroll earlier and leave a gap above the toolbar", () => {
  const threshold = makeThreshold();
  const margin = makeMargin();
  applyCovered(threshold, margin, 64);
  assert.equal(threshold.bottom, 64);
  assert.equal(margin.bottom, 64 + CARET_GAP);
  // The other sides are left alone.
  assert.deepEqual([threshold.top, threshold.left, threshold.right], [0, 0, 0]);
  assert.deepEqual([margin.top, margin.left, margin.right], [DEFAULT_MARGIN, DEFAULT_MARGIN, DEFAULT_MARGIN]);
});

test("when nothing covers the text any more, scrolling goes back to normal", () => {
  const threshold = makeThreshold();
  const margin = makeMargin();
  applyCovered(threshold, margin, 120);
  applyCovered(threshold, margin, 0);
  assert.equal(threshold.bottom, 0);
  assert.equal(margin.bottom, DEFAULT_MARGIN);
});

test("a taller toolbar (an open panel) covers more", () => {
  const threshold = makeThreshold();
  const margin = makeMargin();
  applyCovered(threshold, margin, 64);
  applyCovered(threshold, margin, 300);
  assert.equal(threshold.bottom, 300);
  assert.equal(margin.bottom, 300 + CARET_GAP);
});

test("odd measurements are tidied", () => {
  const threshold = makeThreshold();
  const margin = makeMargin();
  applyCovered(threshold, margin, -20);
  assert.equal(threshold.bottom, 0);
  applyCovered(threshold, margin, 63.6);
  assert.equal(threshold.bottom, 64);
});

test("typewriter scrolling moves the text so the cursor sits at the set height", () => {
  // A 600px writing area with 60px hidden under the toolbar: the cursor belongs 55% of 540px down = 297px.
  const base = { boxTop: 0, boxHeight: 600, covered: 60 };
  assert.equal(typewriterDelta({ ...base, caretTop: 400, caretBottom: 430 }), 415 - 297); // below: scroll down
  assert.equal(typewriterDelta({ ...base, caretTop: 100, caretBottom: 130 }), 115 - 297); // above: scroll up
});

test("typewriter scrolling leaves the page alone when the cursor is already in place", () => {
  const base = { boxTop: 100, boxHeight: 600, covered: 0 };
  const target = 100 + 600 * 0.55;
  assert.equal(typewriterDelta({ ...base, caretTop: target - 10, caretBottom: target + 10 }), 0);
  assert.equal(typewriterDelta({ ...base, caretTop: target - 8, caretBottom: target + 12 }), 0); // 2px off: close enough
  assert.equal(typewriterDelta({ ...base, caretTop: target - 8, caretBottom: target + 14 }), 3); // 3px off: moves
});

test("typewriter height follows the writing area, wherever it is on the screen", () => {
  const a = typewriterDelta({ caretTop: 300, caretBottom: 320, boxTop: 50, boxHeight: 500, covered: 0 });
  const b = typewriterDelta({ caretTop: 350, caretBottom: 370, boxTop: 100, boxHeight: 500, covered: 0 });
  assert.equal(a, b);
});
