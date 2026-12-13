import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, DAY, isEmptyNote, lines, pruneIds, whenLabel, wordCount, type Snapshot } from "../src/lib/history/history.ts";
import { createHistory, memoryHistoryDb } from "../src/lib/history/store.ts";

const snap = (i: number, t: number, extra: Partial<Snapshot> = {}): Snapshot => ({ id: `s${i}`, noteId: "n", t, html: `<p>${i}</p>`, words: 1, reason: "auto", ...extra });

test("lines, words, empty", () => {
  const html = '<!--neonotes:{"lh":1.5}--><h1>Title</h1><p>One &amp; two</p><ul><li><p>Item</p></li></ul>';
  assert.deepEqual(lines(html), ["Title", "One & two", "Item"]);
  assert.equal(wordCount(html), 5);
  assert.ok(isEmptyNote("<p></p>"));
  assert.ok(!isEmptyNote('<p></p><figure data-note-image="1"><img src="x"></figure>'));
});

test("compare", () => {
  const c = compare(["a", "b", "c"], ["a", "c", "d", "e"]);
  assert.deepEqual(c.differs, [false, true, false]);
  assert.equal(c.onlyNow, 2);
});

test("prune: recent kept, then one per day, named kept", () => {
  const now = 100 * DAY + 12 * 3600 * 1000;
  const snaps: Snapshot[] = [];
  for (let i = 0; i < 5; i++) snaps.push(snap(i, now - i * 3600 * 1000)); // within 2 days: all kept
  snaps.push(snap(10, now - 10 * DAY), snap(11, now - 10 * DAY - 1000)); // same day: one goes
  snaps.push(snap(12, now - 400 * DAY)); // too old
  snaps.push(snap(13, now - 400 * DAY, { name: "Draft 1" })); // named: stays
  const drop = pruneIds(snaps, now).sort();
  assert.deepEqual(drop, ["s11", "s12"]);
});

test("prune: caps recent and total", () => {
  const now = 50 * DAY;
  const many = Array.from({ length: 40 }, (_, i) => snap(i, now - i * 1000));
  assert.equal(pruneIds(many, now).length, 10);
});

test("capture: skips empty and unchanged, keeps names", async () => {
  let clock = 1_000_000;
  const h = createHistory(memoryHistoryDb(), () => clock);
  assert.equal(await h.capture("n", "<p></p>", "opened"), null);
  const a = await h.capture("n", "<p>Hello</p>", "opened");
  assert.ok(a);
  clock += 1000;
  assert.equal(await h.capture("n", "<p>Hello</p>", "auto"), null);
  clock += 1000;
  const b = await h.capture("n", "<p>Hello</p>", "manual", { name: " First ", force: true });
  assert.equal(b?.name, "First");
  clock += 1000;
  await h.capture("n", '<!--neonotes:{"lh":2}--><p>Hello world</p>', "auto");
  const list = await h.list("n");
  assert.equal(list.length, 3);
  assert.equal(list[0].html, "<p>Hello world</p>");
  await h.setKeep(list[0].id, true);
  await h.remove(list[2].id);
  assert.equal((await h.list("n")).length, 2);
});

test("whenLabel", () => {
  const now = new Date(2026, 11, 13, 22, 0).getTime();
  assert.match(whenLabel(new Date(2026, 11, 13, 9, 5).getTime(), now), /^Today 09:05$/);
  assert.match(whenLabel(new Date(2026, 11, 12, 23, 59).getTime(), now), /^Yesterday 23:59$/);
  assert.match(whenLabel(new Date(2026, 10, 3, 8, 0).getTime(), now), /^3 Nov 08:00$/);
  assert.match(whenLabel(new Date(2025, 10, 3, 8, 0).getTime(), now), /^3 Nov 2025 08:00$/);
});
