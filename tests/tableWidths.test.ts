import assert from "node:assert/strict";
import { test } from "node:test";
import { columnShares, moveBoundary, type CellInfo } from "../src/lib/editor/tableWidths";
import { noteToDocx } from "../src/lib/export/docx";

const cell = (widths: (number | null)[] = [], colspan = 1, rowspan = 1): CellInfo => ({ widths, colspan, rowspan });
const total = (s: number[]) => Math.round(s.reduce((a, b) => a + b, 0));

test("a table that was never resized has no widths", () => {
  assert.equal(columnShares([[cell(), cell()], [cell(), cell()]]), null);
});

test("saved widths become shares of 100", () => {
  assert.deepEqual(columnShares([[cell([300]), cell([700])]]), [30, 70]);
});

test("a newly added column gets the average and everything still adds to 100", () => {
  const s = columnShares([[cell([300]), cell([700]), cell()]])!;
  assert.equal(s.length, 3);
  assert.equal(total(s), 100);
  assert.ok(s[2] > s[0] && s[2] < s[1]);
});

test("merged cells across and down keep columns in the right places", () => {
  const s = columnShares([[cell([200], 1, 2), cell([300, 500], 2)], [cell([300]), cell([500])]]);
  assert.deepEqual(s, [20, 30, 50]);
});

test("dragging a line changes only the two columns beside it", () => {
  assert.deepEqual(moveBoundary([25, 25, 50], 0, 10, 5), [35, 15, 50]);
});

test("a column can't be squashed below the minimum", () => {
  assert.deepEqual(moveBoundary([50, 50], 0, 90, 10), [90, 10]);
  assert.deepEqual(moveBoundary([50, 50], 0, -90, 10), [10, 90]);
  assert.deepEqual(moveBoundary([4, 96], 0, -10, 10), [4, 96]);
});

test("Word export keeps the column widths", async () => {
  const html = '<table><tbody><tr><td colwidth="250"><p>a</p></td><td colwidth="750"><p>b</p></td></tr></tbody></table>';
  const xml = await noteToDocx({ name: "t", content: html }, new Map()).blob.text();
  const [a, b] = [...xml.matchAll(/<w:gridCol w:w="(\d+)"/g)].map((m) => Number(m[1]));
  assert.ok(Math.abs(b / a - 3) < 0.01, `${a} ${b}`);
});
