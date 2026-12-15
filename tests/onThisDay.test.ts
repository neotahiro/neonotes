import assert from "node:assert/strict";
import { test } from "node:test";
import { isOnThisDay, onThisDay, setOnThisDay } from "../src/lib/onThisDay";
import type { WorkspaceNode } from "../src/lib/types";

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 15, 0).getTime();
const doc = (id: string, createdAt: number, content = "<p>Hello there</p>", extra: Partial<WorkspaceNode> = {}): WorkspaceNode =>
  ({ id, kind: "doc", name: id, parentId: null, favorite: false, content, createdAt, updatedAt: createdAt, ...extra }) as WorkspaceNode;

const today = new Date(2026, 11, 15, 9, 0);

test("only notes from this date in earlier years appear, most recent year first", () => {
  const nodes = [doc("y3", at(2023, 12, 15)), doc("y1", at(2025, 12, 15)), doc("other", at(2025, 12, 16)), doc("now", at(2026, 12, 15))];
  const found = onThisDay(nodes, today);
  assert.deepEqual(found.map((m) => [m.node.id, m.yearsAgo]), [["y1", 1], ["y3", 3]]);
});

test("empty during the first year", () => {
  assert.deepEqual(onThisDay([doc("a", at(2026, 3, 1)), doc("b", at(2026, 12, 15))], today), []);
});

test("empty notes, folders, templates and sealed notes are left out", () => {
  const nodes: WorkspaceNode[] = [
    doc("empty", at(2024, 12, 15), "<p></p>"),
    { ...doc("folder", at(2024, 12, 15)), kind: "folder" },
    { ...doc("Templates", at(2020, 1, 1)), kind: "folder", name: "Templates" },
    doc("tpl", at(2024, 12, 15), "<p>x</p>", { parentId: "Templates" }),
    doc("sealed", at(2024, 12, 15), "", { sealedUntil: "2030-01-01" }),
    doc("ok", at(2024, 12, 15)),
  ];
  assert.deepEqual(onThisDay(nodes, today).map((m) => m.node.id), ["ok"]);
});

test("a 29 February note shows on 28 February in years without a leap day", () => {
  const n = [doc("leap", at(2024, 2, 29))];
  assert.equal(onThisDay(n, new Date(2026, 1, 28)).length, 1);
  assert.equal(onThisDay(n, new Date(2028, 1, 28)).length, 0);
  assert.equal(onThisDay(n, new Date(2028, 1, 29)).length, 1);
});

test("excerpt is short, plain text, and the list is limited", () => {
  const long = `<p>${"word ".repeat(100)}</p>`;
  const found = onThisDay([doc("a", at(2025, 12, 15), long)], today);
  assert.ok(found[0].excerpt.length <= 141 && found[0].excerpt.endsWith("…"));
  const many = Array.from({ length: 9 }, (_, i) => doc(`n${i}`, at(2010 + i, 12, 15)));
  assert.equal(onThisDay(many, today).length, 5);
});

test("the switch is on unless turned off", () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(isOnThisDay(s), true);
  setOnThisDay(false, s);
  assert.equal(isOnThisDay(s), false);
  setOnThisDay(true, s);
  assert.equal(isOnThisDay(s), true);
});
