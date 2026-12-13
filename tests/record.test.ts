import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDeviceWords, bestDay, currentStreak, dayTotals, daysWrittenThisWeek, emptyRecord, heatmap, levelFor, longestStreak, mergeRecords,
  milestones, recordAchievements, sameRecord, sanitizeRecord, updateSettings, withLegacyDays, wordsThisWeek, wordsWithPrefix, EARLIER,
} from "../src/lib/stats/record.ts";

const today = new Date(2026, 11, 13); // Sunday 13 December 2026
const rec = (days: Record<string, Record<string, number>>) => ({ ...emptyRecord(), days });

test("devices add together; merging keeps the larger count per device and never loses a day", () => {
  const a = rec({ "2026-12-12": { phone: 50 }, "2026-12-13": { phone: 10 } });
  const b = rec({ "2026-12-12": { pc: 70, phone: 40 }, "2026-12-11": { pc: 5 } });
  const m = mergeRecords(a, b);
  assert.deepEqual(m.days["2026-12-12"], { phone: 50, pc: 70 });
  assert.equal(dayTotals(m).get("2026-12-12"), 120);
  assert.ok(m.days["2026-12-11"] && m.days["2026-12-13"]);
  assert.ok(sameRecord(mergeRecords(a, b), mergeRecords(b, a)));
  assert.ok(sameRecord(mergeRecords(m, m), m));
});

test("adding words for a device", () => {
  let r = addDeviceWords(emptyRecord(), "dev1", 5, today);
  r = addDeviceWords(r, "dev1", 3, today);
  r = addDeviceWords(r, "dev2", 4, today);
  assert.deepEqual(r.days["2026-12-13"], { dev1: 8, dev2: 4 });
  assert.equal(addDeviceWords(r, "dev1", 0, today), r);
  assert.equal(addDeviceWords(r, "bad id!", 3, today), r);
});

test("settings: newest change wins; values are kept in range", () => {
  const a = updateSettings(emptyRecord(), { dailyGoal: 500 }, 100);
  const b = updateSettings(emptyRecord(), { dailyGoal: 800, celebrate: false }, 200);
  assert.equal(mergeRecords(a, b).settings.dailyGoal, 800);
  assert.equal(mergeRecords(b, a).settings.celebrate, false);
  assert.equal(updateSettings(emptyRecord(), { dailyGoal: 1, weeklyDays: 99 }).settings.dailyGoal, 10);
  assert.equal(updateSettings(emptyRecord(), { weeklyDays: 99 }).settings.weeklyDays, 7);
});

test("sanitising drops junk and keeps good data", () => {
  const r = sanitizeRecord({
    days: { "2026-01-02": { a: 5, "bad key": 3, b: -1, c: "x" }, nope: { a: 1 } },
    achieved: { "words-1000": "2026-02-03", "streak-7": "earlier", evil: "x", "words-5": "yesterday" },
    baselined: true, settings: { dailyGoal: 1e9, weeklyDays: 3, celebrate: false, at: 5 },
  });
  assert.deepEqual(r.days, { "2026-01-02": { a: 5 } });
  assert.deepEqual(r.achieved, { "words-1000": "2026-02-03", "streak-7": "earlier" });
  assert.equal(r.settings.dailyGoal, 20000);
  assert.equal(r.settings.celebrate, false);
  assert.deepEqual(sanitizeRecord("garbage").days, {});
});

test("legacy per-device days become this device's counts", () => {
  const r = withLegacyDays(emptyRecord(), "me", { "2026-12-10": 40, bad: 3 });
  assert.deepEqual(r.days, { "2026-12-10": { me: 40 } });
  assert.equal(withLegacyDays(r, "me", { "2026-12-10": 10 }).days["2026-12-10"].me, 40);
});

test("streaks", () => {
  const totals = dayTotals(rec({
    "2026-12-13": { a: 1 }, "2026-12-12": { a: 1 }, "2026-12-11": { a: 1 }, "2026-12-09": { a: 1 }, "2026-12-08": { a: 1 },
  }));
  assert.equal(currentStreak(totals, today), 3);
  assert.equal(longestStreak(totals), 3);
  // Nothing written yet today: yesterday's streak still stands.
  assert.equal(currentStreak(dayTotals(rec({ "2026-12-12": { a: 1 }, "2026-12-11": { a: 1 } })), today), 2);
  assert.equal(currentStreak(dayTotals(rec({ "2026-12-10": { a: 1 } })), today), 0);
  assert.equal(longestStreak(new Map()), 0);
  // across a month end
  assert.equal(longestStreak(dayTotals(rec({ "2026-11-30": { a: 1 }, "2026-12-01": { a: 1 }, "2026-12-02": { a: 1 } }))), 3);
});

test("weekly, monthly, best day", () => {
  const totals = dayTotals(rec({ "2026-12-13": { a: 10 }, "2026-12-07": { a: 5 }, "2026-12-06": { a: 99 }, "2026-11-30": { a: 1 } }));
  assert.equal(wordsThisWeek(totals, today), 10); // the week starts on Sunday 13th
  assert.equal(daysWrittenThisWeek(totals, today), 1);
  assert.equal(wordsWithPrefix(totals, "2026-12"), 114);
  assert.deepEqual(bestDay(totals), { day: "2026-12-06", words: 99 });
  assert.equal(bestDay(new Map()), null);
});

test("heatmap: 53 columns of 7, last contains today, future flagged, levels follow the goal", () => {
  const totals = dayTotals(rec({ "2026-12-13": { a: 300 }, "2026-12-12": { a: 100 }, "2026-12-11": { a: 10 } }));
  const cols = heatmap(totals, today, 300);
  assert.equal(cols.length, 53);
  assert.ok(cols.every((c) => c.cells.length === 7));
  const last = cols[52].cells;
  assert.equal(last[0].day, "2026-12-13"); // Sunday at the top
  assert.equal(last[0].level, 4);
  assert.ok(last.slice(1).every((c) => c.future));
  assert.equal(cols[51].cells[6].level, 2); // Saturday 12th: 100/300 is a third of the goal
  assert.equal(cols[51].cells[5].level, 1);
  assert.ok(cols.filter((c) => c.month).length >= 11);
  assert.equal(levelFor(0, 300), 0);
  assert.equal(levelFor(75, 300), 2);
  assert.equal(levelFor(74, 300), 1);
  assert.equal(levelFor(299, 300), 3);
  assert.equal(levelFor(1000, 300), 4);
});

test("milestones: first pass marks met ones 'earlier' without announcing; later ones are dated and announced", () => {
  let r = rec({});
  let list = milestones(r, 12000, today);
  assert.deepEqual(list.filter((m) => m.reached).map((m) => m.id), ["words-1000", "words-10000"]);
  let res = recordAchievements(r, list, today);
  assert.deepEqual(res.announce, []);
  assert.equal(res.record.achieved["words-1000"], EARLIER);
  assert.ok(res.record.baselined);
  r = res.record;
  list = milestones(r, 52000, today);
  res = recordAchievements(r, list, today);
  assert.deepEqual(res.announce.map((m) => m.id), ["words-50000"]);
  assert.equal(res.record.achieved["words-50000"], "2026-12-13");
  // Once reached, it stays reached even if words are deleted.
  assert.ok(milestones(res.record, 100, today).find((m) => m.id === "words-50000")!.reached);
  // nothing new: same object back
  assert.equal(recordAchievements(res.record, milestones(res.record, 52000, today), today).record, res.record);
});

test("streak milestone from the record", () => {
  const r = rec({ "2026-12-13": { a: 1 }, "2026-12-12": { a: 1 }, "2026-12-11": { a: 1 } });
  const m = milestones(r, 0, today).find((x) => x.id === "streak-3")!;
  assert.ok(m.reached);
  assert.equal(m.current, 3);
});

test("achievement dates merge: real dates beat 'earlier'; the earlier of two dates wins", () => {
  const a = { ...emptyRecord(), achieved: { "words-1000": EARLIER, "streak-3": "2026-12-05" }, baselined: true };
  const b = { ...emptyRecord(), achieved: { "words-1000": "2026-12-02", "streak-3": "2026-12-01" } };
  const m = mergeRecords(a, b);
  assert.equal(m.achieved["words-1000"], "2026-12-02");
  assert.equal(m.achieved["streak-3"], "2026-12-01");
  assert.ok(m.baselined);
});

import { formatDay } from "../src/lib/stats/record.ts";
test("formatDay", () => {
  assert.equal(formatDay("2026-12-09"), "Wed 9 Dec 2026");
  assert.equal(formatDay("nonsense"), "nonsense");
});
