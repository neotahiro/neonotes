import assert from "node:assert/strict";
import { test } from "node:test";
import { recentNotes, timeAgo } from "../src/lib/recent";

const node = (name: string, kind: string, updatedAt: number, createdAt = 0) => ({ name, kind, updatedAt, createdAt });

test("recent notes are the latest changed notes, newest first, without folders", () => {
  const nodes = [node("old", "doc", 100), node("folder", "folder", 900), node("new", "doc", 500), node("mid", "doc", 300)];
  assert.deepEqual(recentNotes(nodes, 2).map((n) => n.name), ["new", "mid"]);
});

test("notes changed at the same moment fall back to the newest created", () => {
  const nodes = [node("a", "doc", 100, 1), node("b", "doc", 100, 2)];
  assert.deepEqual(recentNotes(nodes).map((n) => n.name), ["b", "a"]);
});

test("recent notes does not change the list it is given", () => {
  const nodes = [node("a", "doc", 1), node("b", "doc", 2)];
  recentNotes(nodes);
  assert.deepEqual(nodes.map((n) => n.name), ["a", "b"]);
});

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const now = at(2026, 12, 12, 12, 0);

test("very recent changes read as just now", () => {
  assert.equal(timeAgo(now - 10 * 1000, now), "Just now");
  assert.equal(timeAgo(now + 60 * 1000, now), "Just now"); // a clock a little ahead
});

test("minutes and hours", () => {
  assert.equal(timeAgo(now - 5 * 60000, now), "5 min ago");
  assert.equal(timeAgo(now - 59 * 60000, now), "59 min ago");
  assert.equal(timeAgo(at(2026, 12, 12, 11, 0), now), "1 hour ago");
  assert.equal(timeAgo(at(2026, 12, 12, 7, 0), now), "5 hours ago");
});

test("after a day it counts calendar days", () => {
  assert.equal(timeAgo(at(2026, 12, 11, 9, 0), now), "Yesterday");
  assert.equal(timeAgo(at(2026, 12, 11, 23, 0), at(2026, 12, 13, 0, 30)), "2 days ago"); // by the calendar, not by 24-hour blocks
  assert.equal(timeAgo(at(2026, 12, 11, 20, 0), at(2026, 12, 12, 7, 0)), "11 hours ago");
});

test("a few days, then a date", () => {
  assert.equal(timeAgo(at(2026, 12, 9), now), "3 days ago");
  assert.equal(timeAgo(at(2026, 12, 5), now), "5 Dec");
  assert.equal(timeAgo(at(2025, 3, 2), now), "2 Mar 2025");
});
