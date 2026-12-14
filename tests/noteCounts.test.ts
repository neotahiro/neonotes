import assert from "node:assert/strict";
import { test } from "node:test";
import { countInContent, depthOf, exactCounts } from "../src/lib/stats/noteCounts.ts";
import { milestones, emptyRecord, addDeviceWords, mergeRecords, sanitizeRecord, rankFor, totalPoints, NO_STATS, RARITY_POINTS, type WritingRecord } from "../src/lib/stats/record.ts";

test("counting what is inside a note", () => {
  const replies = JSON.stringify([{ id: "r1", text: "yes", created: 1 }, { id: "r2", text: "no", created: 2 }]).replaceAll('"', "&quot;");
  const html = `<p><span data-comment-id="c1" data-comment="x" data-replies="${replies}">a</span><span data-comment-id="c1" data-replies="${replies}">b</span> <span data-comment-id="c2">z</span>` +
    `<span data-note-link="n1">L</span><span data-note-link="n1">L</span><span data-note-link="n2">M</span><sup data-footnote-id="f1"></sup></p><blockquote><p>q</p></blockquote>`;
  const c = countInContent(html);
  assert.deepEqual({ ...c }, { footnotes: 1, linkIds: ["n1", "n1", "n2"], quotes: 1, comments: 2, replies: 2 });
});

test("depth and exact counts", () => {
  const parents = new Map<string, string | null>([["a", null], ["b", "a"], ["c", "b"], ["n", "c"], ["top", null]]);
  assert.equal(depthOf("n", parents), 3);
  assert.equal(depthOf("top", parents), 0);
  assert.deepEqual(exactCounts([3, 100, 777, 12]), [100, 777]);
});

const D = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0);
const write = (rec: WritingRecord, when: Date, words = 100, dev = "d1") => addDeviceWords(rec, dev, words, when);
const find = (rec: WritingRecord, id: string, stats = NO_STATS, today = D(2030, 6, 1)) => milestones(rec, stats, today).find((m) => m.id === id)!;

test("hours are remembered per day and merge by OR", () => {
  let a = write(emptyRecord(), D(2026, 12, 1, 2));
  let b = write(emptyRecord(), D(2026, 12, 1, 23), 50, "d2");
  const m = mergeRecords(a, b);
  assert.equal(m.hours["2026-12-01"], (1 << 2) | (1 << 23));
  assert.deepEqual(sanitizeRecord(JSON.parse(JSON.stringify(m))).hours, m.hours);
  assert.deepEqual(sanitizeRecord({ hours: { "2026-12-01": 1e9, "bad": 3, "2026-12-02": 5 } }).hours, { "2026-12-02": 5 });
});

test("time of day milestones", () => {
  let r = emptyRecord();
  for (const d of [1, 2, 3]) r = write(r, D(2026, 12, d, 1)); // after midnight
  assert.ok(find(r, "owl-3").reached);
  assert.ok(!find(r, "early-3").reached);
  r = write(r, D(2026, 12, 4, 9)); // morning
  assert.ok(!find(r, "clock-4").reached); // night and morning so far
  r = write(r, D(2026, 12, 4, 15)); // afternoon
  r = write(r, D(2026, 12, 4, 20)); // evening
  assert.ok(find(r, "clock-4").reached);
  assert.equal(find(r, "hours-24").current, 4); // the hours 1, 9, 15 and 20
});

test("midnight oil needs both sides of midnight", () => {
  let r = write(emptyRecord(), D(2026, 12, 1, 23));
  assert.ok(!find(r, "midnight-1").reached);
  r = write(r, D(2026, 12, 2, 0));
  assert.ok(find(r, "midnight-1").reached);
  assert.equal(find(r, "midnight-1").rarity, "secret");
});

test("special dates", () => {
  assert.ok(find(write(emptyRecord(), D(2030, 3, 2)), "palin-1").reached);
  assert.ok(!find(write(emptyRecord(), D(2030, 3, 3)), "palin-1").reached);
  assert.ok(find(write(emptyRecord(), D(2026, 11, 11)), "twin-1").reached);
  assert.ok(find(write(emptyRecord(), D(2027, 1, 1)), "newyear-1").reached);
  assert.ok(find(write(emptyRecord(), D(2028, 2, 29)), "leap-1").reached);
  assert.ok(find(write(emptyRecord(), D(2026, 11, 13)), "friday-1").reached); // a Friday
  let r = write(emptyRecord(), D(2026, 12, 9));
  assert.ok(!find(r, "anniv-1").reached);
  r = write(r, D(2027, 12, 9));
  assert.ok(find(r, "anniv-1").reached);
});

test("habit milestones", () => {
  let r = emptyRecord();
  for (const d of [1, 3, 5, 7]) r = write(r, D(2026, 3, d)); // each one day apart
  assert.ok(find(r, "never-3").reached);
  assert.ok(!find(r, "never-10").reached);

  // a month away, then a week in a row
  let p = write(emptyRecord(), D(2026, 1, 1));
  for (let d = 10; d <= 16; d++) p = write(p, D(2026, 3, d));
  assert.ok(find(p, "phoenix-1").reached);
  let q = write(emptyRecord(), D(2026, 1, 1));
  for (let d = 10; d <= 15; d++) q = write(q, D(2026, 3, d));
  assert.ok(!find(q, "phoenix-1").reached);

  // twelve weekends in a row
  let w = emptyRecord();
  for (let i = 0; i < 12; i++) { const sat = new Date(2026, 0, 3 + 7 * i); w = write(w, sat); w = write(w, new Date(2026, 0, 4 + 7 * i)); }
  assert.ok(find(w, "warrior-12").reached);
  assert.equal(find(w, "warrior-12").rarity, "epic");

  // every month of a year
  let y = emptyRecord();
  for (let m = 1; m <= 12; m++) y = write(y, D(2026, m, 5));
  assert.ok(find(y, "seasons-12").reached);
  assert.equal(find(y, "year-200").current, 12);
});

test("two devices in a day", () => {
  let r = write(emptyRecord(), D(2026, 5, 1), 100, "phone");
  assert.ok(!find(r, "screens-1").reached);
  r = write(r, D(2026, 5, 1), 100, "pc");
  assert.ok(find(r, "screens-1").reached);
});

test("note-based milestones, secrets and points", () => {
  const stats = { ...NO_STATS, notes: 60, depth: 4, folders: 6, links: 12, mostLinks: 11, linkedNotes: 5, quotes: 12, comments: 11, replies: 6, questionNotes: 25, exactWords: [100, 777], longNotes: 3, dictionaryWords: 12, savedSearches: 3 };
  const list = milestones(emptyRecord(), stats, D(2030, 6, 1));
  const ok = (id: string) => assert.ok(list.find((m) => m.id === id)!.reached, id);
  ["nest-4", "folders-5", "links-10", "weaver-10", "quotes-10", "comments-10", "replies-5", "questions-20", "drabble-1", "lucky-1", "longcount-3", "dict-10", "searches-3"].forEach(ok);
  assert.ok(!list.find((m) => m.id === "linked-20")!.reached);
  const lucky = list.find((m) => m.id === "lucky-1")!;
  assert.ok(lucky.secret && lucky.points === 100);
  assert.equal(list.find((m) => m.id === "words-50000")!.points, RARITY_POINTS.epic);
});

test("ids are unique and valid; points and ranks", () => {
  const list = milestones(emptyRecord(), NO_STATS, D(2030, 6, 1));
  assert.equal(new Set(list.map((m) => m.id)).size, list.length);
  assert.ok(list.every((m) => /^[a-z]+-\d+$/.test(m.id)));
  assert.ok(list.length > 100);
  assert.equal(totalPoints(list), 0);
  assert.equal(rankFor(0).title, "Blank Page");
  assert.equal(rankFor(260).title, "Wordsmith");
  assert.equal(rankFor(260).next?.title, "Storyteller");
  assert.equal(rankFor(99999).next, null);
});
