import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activeFor, archivedCapsules, canOpen, countdownText, daysLeft, emptyCapsules, hideSealed, isFutureDay, isLockedNode, lockedKeys, mergeCapsules,
  openCapsule, presetDay, readyCapsules, removeArchived, sanitizeCapsules, seal, sealedCapsules, setReflection, formatDay, type Capsules, type SealInput,
} from "../src/lib/capsule/capsule.ts";
import type { WorkspaceNode } from "../src/lib/types.ts";

const TODAY = "2026-12-14";
const input = (over: Partial<SealInput> = {}): SealInput => ({ noteKey: "n1", noteName: "Dear me", html: "<p>Hello future</p>", title: "", description: "", message: "", openOn: "2027-12-14", ...over });
const sealed = (s: Capsules = emptyCapsules(), over: Partial<SealInput> = {}, now = 1000) => {
  const r = seal(s, input(over), now, TODAY);
  assert.ok(r.ok);
  return r.ok ? r : (null as never);
};
const node = (id: string, kind: "doc" | "folder" = "doc", extra: Partial<WorkspaceNode> = {}): WorkspaceNode => ({ id, kind, name: `Name ${id}`, parentId: null, favorite: true, content: "<p>secret</p>", createdAt: 1, updatedAt: 1, ...extra });

test("dates: future only, presets, formatting", () => {
  assert.ok(isFutureDay("2026-12-15", TODAY));
  assert.ok(!isFutureDay(TODAY, TODAY));
  assert.ok(!isFutureDay("2026-12-13", TODAY));
  assert.ok(!isFutureDay("2027-02-30", TODAY));
  assert.ok(!isFutureDay("soon", TODAY));
  const d = new Date(2026, 11, 14);
  assert.equal(presetDay("week", d), "2026-12-21");
  assert.equal(presetDay("month", d), "2027-01-14");
  assert.equal(presetDay("6months", d), "2027-06-14");
  assert.equal(presetDay("year", d), "2027-12-14");
  assert.equal(presetDay("5years", d), "2031-12-14");
  assert.equal(presetDay("month", new Date(2027, 0, 31)), "2027-02-28");
  assert.equal(presetDay("year", new Date(2028, 1, 29)), "2029-02-28");
  assert.equal(formatDay("2027-12-04"), "4 Dec 2027");
});

test("sealing rules are enforced in the data", () => {
  const a = sealed();
  assert.equal(a.capsule.title, "Time capsule");
  assert.equal(a.capsule.words, 2);
  assert.ok(activeFor(a.capsules, "n1"));
  // one capsule per note
  assert.deepEqual(seal(a.capsules, input(), 2000, TODAY), { ok: false, reason: "already" });
  // another note is fine
  assert.ok(seal(a.capsules, input({ noteKey: "n2" }), 2000, TODAY).ok);
  // no past or present date
  assert.deepEqual(seal(emptyCapsules(), input({ openOn: TODAY }), 1, TODAY), { ok: false, reason: "date" });
  assert.deepEqual(seal(emptyCapsules(), input({ openOn: "2020-01-01" }), 1, TODAY), { ok: false, reason: "date" });
  // nothing to seal
  assert.deepEqual(seal(emptyCapsules(), input({ html: "<p> </p>" }), 1, TODAY), { ok: false, reason: "empty" });
  assert.ok(seal(emptyCapsules(), input({ html: '<figure><img src="x"></figure>' }), 1, TODAY).ok);
});

test("opening only when the day has come, and never twice", () => {
  const a = sealed();
  const id = a.capsule.id;
  assert.equal(openCapsule(a.capsules, id, 5, "2027-12-13"), a.capsules);
  assert.ok(!canOpen(a.capsule, "2027-12-13"));
  assert.ok(canOpen(a.capsule, "2027-12-14"));
  assert.ok(canOpen(a.capsule, "2030-01-01")); // a missed day still opens
  const opened = openCapsule(a.capsules, id, 5, "2028-01-02");
  assert.equal(opened.items[id].openedAt, 5);
  assert.equal(openCapsule(opened, id, 9, "2028-01-02"), opened);
  assert.equal(activeFor(opened, "n1"), null);
  // the note can be sealed again afterwards
  assert.ok(seal(opened, input({ openOn: "2029-01-01" }), 20, "2028-01-02").ok);
  assert.equal(daysLeft(a.capsule, "2027-12-12"), 2);
  assert.equal(countdownText(a.capsule, "2027-12-13"), "tomorrow");
  assert.equal(countdownText(a.capsule, "2027-12-14"), "today");
  assert.equal(countdownText(a.capsule, TODAY), "in 12 months");
  assert.deepEqual(readyCapsules(a.capsules, "2027-12-14").map((c) => c.id), [id]);
  assert.deepEqual(readyCapsules(a.capsules, "2027-12-13"), []);
});

test("reflection is separate from the snapshot", () => {
  const a = sealed();
  const id = a.capsule.id;
  assert.equal(setReflection(a.capsules, id, "hi", 5), a.capsules); // not opened yet
  const opened = openCapsule(a.capsules, id, 5, "2028-01-01");
  const r1 = setReflection(opened, id, "  I am proud of you.  ", 10);
  assert.equal(r1.items[id].reflection?.text, "I am proud of you.");
  assert.equal(r1.items[id].html, "<p>Hello future</p>");
  assert.equal(setReflection(r1, id, "I am proud of you.", 11), r1);
  const r2 = setReflection(r1, id, "Changed my mind", 12);
  assert.equal(r2.items[id].reflection?.text, "Changed my mind");
});

test("removal: only opened ones, and it sticks", () => {
  const a = sealed();
  const id = a.capsule.id;
  assert.equal(removeArchived(a.capsules, id), a.capsules); // sealed: refused
  const opened = openCapsule(a.capsules, id, 5, "2028-01-01");
  assert.equal(archivedCapsules(opened).length, 1);
  const gone = removeArchived(opened, id);
  assert.equal(archivedCapsules(gone).length, 0);
  assert.equal(gone.items[id].html, "");
  // another device still has it unchanged: the removal wins
  const m = mergeCapsules(opened, gone);
  assert.ok(m.items[id].gone);
  // a forged "removed" on a sealed capsule is ignored
  const forged = sanitizeCapsules({ items: { [id]: { ...a.capsule, gone: true } } });
  assert.equal(forged.items[id].gone, undefined);
  assert.equal(forged.items[id].html, "<p>Hello future</p>");
  const forged2 = mergeCapsules(a.capsules, { v: 1, items: { [id]: { ...a.capsule, gone: true, html: "" } } });
  assert.ok(!forged2.items[id].gone);
});

test("merge: opened wins on any device, newer reflection wins", () => {
  const a = sealed();
  const id = a.capsule.id;
  const phone = a.capsules; // still sealed there
  const pc = setReflection(openCapsule(a.capsules, id, 50, "2028-01-01"), id, "From the PC", 60);
  const m = mergeCapsules(phone, pc);
  assert.equal(m.items[id].openedAt, 50);
  assert.equal(m.items[id].reflection?.text, "From the PC");
  const other = setReflection(openCapsule(a.capsules, id, 40, "2028-01-01"), id, "From the phone", 70);
  const m2 = mergeCapsules(pc, other);
  assert.equal(m2.items[id].openedAt, 40);
  assert.equal(m2.items[id].reflection?.text, "From the phone");
  assert.equal(m2.items[id].html, "<p>Hello future</p>");
});

test("locked notes: keys, hiding", () => {
  const a = sealed(emptyCapsules(), { title: "For 2027", noteKey: "n1" });
  const nodes = [node("n1"), node("n2"), node("f1", "folder")];
  assert.deepEqual([...lockedKeys(a.capsules)], ["n1"]);
  assert.ok(isLockedNode(nodes[0], a.capsules));
  assert.ok(!isLockedNode(nodes[1], a.capsules));
  assert.ok(!isLockedNode(nodes[2], a.capsules));
  const shown = hideSealed(nodes, a.capsules);
  assert.equal(shown[0].name, "For 2027");
  assert.equal(shown[0].content, "");
  assert.equal(shown[0].sealedUntil, "2027-12-14");
  assert.equal(shown[0].favorite, false);
  assert.equal(shown[1], nodes[1]); // untouched notes are the very same objects
  assert.equal(hideSealed(nodes, emptyCapsules()), nodes);
  // a note that came from Drive remembers its first id
  const viaDrive = node("local-x", "doc", { sync: { driveId: "d", version: 1, parentId: null, modified: "", localId: "n1" } });
  assert.ok(isLockedNode(viaDrive, a.capsules));
});

test("sanitize drops junk and keeps the rest", () => {
  const a = sealed();
  const s = sanitizeCapsules({ items: { good: { ...a.capsule, id: "x" }, "bad id!": a.capsule, nodate: { ...a.capsule, openOn: "soon" }, junk: 5 } });
  assert.deepEqual(Object.keys(s.items), ["good"]);
  assert.equal(s.items.good.id, "good");
  assert.deepEqual(sanitizeCapsules("x"), emptyCapsules());
  assert.equal(sealedCapsules(s).length, 1);
});
