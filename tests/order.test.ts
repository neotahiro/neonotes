import assert from "node:assert/strict";
import { test } from "node:test";
import { GAP, applyPatches, planPlacement, planSort, planStep, resolveDrop, siblingsOf, zoneFor, type Patch } from "../src/lib/order";
import { byDisplayOrder } from "../src/lib/tree";
import type { WorkspaceNode } from "../src/lib/types";

let clock = 1_700_000_000_000; // real creation times are timestamps like this
const node = (id: string, parentId: string | null = null, extra: Partial<WorkspaceNode> = {}): WorkspaceNode => ({
  id, kind: "doc", name: id, parentId, favorite: false, content: "", createdAt: (clock += 10), updatedAt: 1, ...extra,
});
const folder = (id: string, parentId: string | null = null, extra: Partial<WorkspaceNode> = {}) => node(id, parentId, { kind: "folder", ...extra });
const ids = (nodes: WorkspaceNode[], parentId: string | null = null) => siblingsOf(nodes, parentId).map((n) => n.id);
const apply = (nodes: WorkspaceNode[], patches: Patch[] | null) => {
  assert.ok(patches, "expected a change");
  return applyPatches(nodes, patches, 99);
};

test("never-moved notes keep their creation order", () => {
  assert.deepEqual(ids([node("a"), node("b"), node("c")]), ["a", "b", "c"]);
});

test("moving an item between two others changes only that item", () => {
  const list = [node("a"), node("b"), node("c"), node("d")];
  const patches = planPlacement(list, "d", { parentId: null, beforeId: "b" })!;
  assert.equal(patches.length, 1);
  assert.equal(patches[0].id, "d");
  assert.deepEqual(ids(apply(list, patches)), ["a", "d", "b", "c"]);
});

test("moving to the very top and to the very end", () => {
  const list = [node("a"), node("b"), node("c")];
  assert.deepEqual(ids(apply(list, planPlacement(list, "c", { parentId: null, beforeId: "a" }))), ["c", "a", "b"]);
  assert.deepEqual(ids(apply(list, planPlacement(list, "a", { parentId: null, beforeId: null }))), ["b", "c", "a"]);
});

test("putting an item where it already is changes nothing", () => {
  const list = [node("a"), node("b"), node("c")];
  assert.equal(planPlacement(list, "b", { parentId: null, beforeId: "c" }), null);
  assert.equal(planPlacement(list, "c", { parentId: null, beforeId: null }), null);
});

test("a long series of moves always matches what was asked for", () => {
  let list = [node("a"), node("b"), node("c"), node("d"), node("e"), node("f")];
  const expected = ["a", "b", "c", "d", "e", "f"];
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648) % n);
  for (let step = 0; step < 300; step++) {
    const moving = expected[rnd(expected.length)];
    const rest = expected.filter((x) => x !== moving);
    const at = rnd(rest.length + 1);
    const patches = planPlacement(list, moving, { parentId: null, beforeId: rest[at] ?? null });
    if (patches) list = applyPatches(list, patches, step);
    expected.splice(0, expected.length, ...rest.slice(0, at), moving, ...rest.slice(at));
    assert.deepEqual(ids(list), expected, `after step ${step}`);
  }
});

test("when the room between neighbours runs out, the folder is renumbered and the order still holds", () => {
  // Keep dropping an item into the gap right after "a", which halves the gap every time.
  let list = [node("a"), node("b"), ...Array.from({ length: 40 }, (_, i) => node(`x${i}`))];
  const expected = ["a", "b", ...Array.from({ length: 40 }, (_, i) => `x${i}`)];
  let renumbered = false;
  for (let i = 0; i < 40; i++) {
    const moving = `x${i}`;
    const patches = planPlacement(list, moving, { parentId: null, beforeId: "b" });
    if (patches && patches.length > 1) renumbered = true;
    if (patches) list = applyPatches(list, patches, i);
    const rest = expected.filter((x) => x !== moving);
    rest.splice(rest.indexOf("b"), 0, moving);
    expected.splice(0, expected.length, ...rest);
    assert.deepEqual(ids(list), expected);
  }
  assert.ok(renumbered, "expected at least one renumbering");
});

test("moving into another folder puts the item at the end of that folder", () => {
  const list = [folder("F"), node("a"), node("in1", "F"), node("in2", "F")];
  const out = apply(list, planPlacement(list, "a", { parentId: "F", beforeId: null }));
  assert.deepEqual(ids(out, "F"), ["in1", "in2", "a"]);
  assert.equal(out.find((n) => n.id === "a")!.parentId, "F");
  assert.deepEqual(ids(out), ["F"]);
});

test("moving to the top level works, and into an empty folder", () => {
  const list = [folder("F"), folder("G"), node("a", "F")];
  assert.deepEqual(ids(apply(list, planPlacement(list, "a", { parentId: null, beforeId: null }))), ["F", "G", "a"]);
  const out = apply(list, planPlacement(list, "a", { parentId: "G", beforeId: null }));
  assert.deepEqual(ids(out, "G"), ["a"]);
});

test("a folder can't be put inside itself or anything in it, and a note can't be a destination", () => {
  const list = [folder("F"), folder("G", "F"), node("a")];
  assert.equal(planPlacement(list, "F", { parentId: "F", beforeId: null }), null);
  assert.equal(planPlacement(list, "F", { parentId: "G", beforeId: null }), null);
  assert.equal(planPlacement(list, "F", { parentId: "a", beforeId: null }), null);
  assert.equal(planPlacement(list, "F", { parentId: "missing", beforeId: null }), null);
  assert.equal(planPlacement(list, "ghost", { parentId: null, beforeId: null }), null);
});

test("pinned items stay above unpinned ones, and can't be placed across the line", () => {
  const list = [node("p1", null, { pinned: true }), node("p2", null, { pinned: true }), node("u1"), node("u2")];
  assert.deepEqual(ids(list), ["p1", "p2", "u1", "u2"]);
  assert.equal(planPlacement(list, "u2", { parentId: null, beforeId: "p1" }), null);
  assert.equal(planPlacement(list, "p2", { parentId: null, beforeId: "u1" }), null);
  assert.deepEqual(ids(apply(list, planPlacement(list, "p2", { parentId: null, beforeId: "p1" }))), ["p2", "p1", "u1", "u2"]);
  assert.deepEqual(ids(apply(list, planPlacement(list, "u2", { parentId: null, beforeId: "u1" }))), ["p1", "p2", "u2", "u1"]);
  // To the end of the group is still allowed.
  assert.deepEqual(ids(apply(list, planPlacement(list, "p1", { parentId: null, beforeId: null }))), ["p2", "p1", "u1", "u2"]);
});

test("a pinned item moved into a folder lands among that folder's pinned items", () => {
  const list = [folder("F"), node("p", null, { pinned: true }), node("fp", "F", { pinned: true }), node("fu", "F")];
  const out = apply(list, planPlacement(list, "p", { parentId: "F", beforeId: null }));
  assert.deepEqual(ids(out, "F"), ["fp", "p", "fu"]);
});

test("moving up and down swaps with the neighbour, and stops at the edges", () => {
  const list = [node("a"), node("b"), node("c")];
  assert.deepEqual(ids(apply(list, planStep(list, "b", -1))), ["b", "a", "c"]);
  assert.deepEqual(ids(apply(list, planStep(list, "b", 1))), ["a", "c", "b"]);
  assert.deepEqual(ids(apply(list, planStep(list, "a", 1))), ["b", "a", "c"]);
  assert.equal(planStep(list, "a", -1), null);
  assert.equal(planStep(list, "c", 1), null);
});

test("moving up or down never crosses between pinned and unpinned", () => {
  const list = [node("p", null, { pinned: true }), node("u1"), node("u2")];
  assert.equal(planStep(list, "u1", -1), null);
  assert.equal(planStep(list, "p", 1), null);
  assert.deepEqual(ids(apply(list, planStep(list, "u1", 1))), ["p", "u2", "u1"]);
});

test("sorting A to Z, Z to A, newest and oldest", () => {
  const list = [node("banana"), node("Apple"), node("cherry"), node("note 10"), node("note 2")];
  assert.deepEqual(ids(apply(list, planSort(list, null, "az"))), ["Apple", "banana", "cherry", "note 2", "note 10"]);
  assert.deepEqual(ids(apply(list, planSort(list, null, "za"))), ["note 10", "note 2", "cherry", "banana", "Apple"]);
  assert.deepEqual(ids(apply(list, planSort(list, null, "newest"))), ["note 2", "note 10", "cherry", "Apple", "banana"]);
  const shuffled = apply(list, planSort(list, null, "za"));
  assert.deepEqual(ids(apply(shuffled, planSort(shuffled, null, "oldest"))), ["banana", "Apple", "cherry", "note 10", "note 2"]);
});

test("sorting keeps pinned items on top and only touches the chosen folder", () => {
  const list = [node("zed", null, { pinned: true }), node("amy", null, { pinned: true }), node("m"), node("b"), folder("F"), node("zz", "F"), node("aa", "F")];
  const out = apply(list, planSort(list, null, "az"));
  assert.deepEqual(ids(out), ["amy", "zed", "b", "F", "m"]);
  assert.deepEqual(ids(out, "F"), ["zz", "aa"]); // untouched
  assert.deepEqual(ids(apply(out, planSort(out, "F", "az")), "F"), ["aa", "zz"]);
});

test("sorting a folder that is already in that order does nothing", () => {
  const list = [node("a"), node("b"), node("c")];
  assert.equal(planSort(list, null, "oldest"), null);
  assert.equal(planSort([], null, "az"), null);
});

test("sorting an empty-named note treats it as Untitled", () => {
  const list = [node("b", null, { name: "Banana" }), node("e", null, { name: "" }), node("a", null, { name: "Apple" })];
  assert.deepEqual(ids(apply(list, planSort(list, null, "az"))), ["a", "b", "e"]);
});

test("new notes made after a reorder land at the end of the folder", () => {
  let list = [node("a"), node("b"), node("c")];
  list = apply(list, planPlacement(list, "c", { parentId: null, beforeId: "a" }));
  list = [...list, node("fresh")];
  assert.deepEqual(ids(list), ["c", "a", "b", "fresh"]);
  list = apply(list, planSort(list, null, "za"));
  list = [...list, node("fresher")];
  assert.equal(ids(list).at(-1), "fresher");
});

test("the drop zones depend on what is under the pointer", () => {
  assert.equal(zoneFor("doc", false, 0.2), "before");
  assert.equal(zoneFor("doc", false, 0.8), "after");
  assert.equal(zoneFor("folder", false, 0.1), "before");
  assert.equal(zoneFor("folder", false, 0.5), "inside");
  assert.equal(zoneFor("folder", false, 0.9), "after");
  assert.equal(zoneFor("folder", true, 0.1), "before");
  assert.equal(zoneFor("folder", true, 0.9), "inside");
});

test("dropping on the top or bottom of a row puts the item before or after it", () => {
  const list = [node("a"), node("b"), node("c")];
  assert.deepEqual(ids(apply(list, resolveDrop(list, "c", "a", "before")!.patches)), ["c", "a", "b"]);
  assert.deepEqual(ids(apply(list, resolveDrop(list, "a", "b", "after")!.patches)), ["b", "a", "c"]);
  assert.deepEqual(ids(apply(list, resolveDrop(list, "a", "c", "after")!.patches)), ["b", "c", "a"]);
});

test("dropping on the middle of a folder moves the item inside, and onto an open folder it lands at the top", () => {
  const list = [folder("F"), node("a"), node("x", "F"), node("y", "F")];
  const closed = apply(list, resolveDrop(list, "a", "F", "inside", false)!.patches);
  assert.deepEqual(ids(closed, "F"), ["x", "y", "a"]);
  const open = apply(list, resolveDrop(list, "a", "F", "inside", true)!.patches);
  assert.deepEqual(ids(open, "F"), ["a", "x", "y"]);
});

test("dropping after a row inside a folder keeps the item in that folder", () => {
  const list = [folder("F"), node("a"), node("x", "F"), node("y", "F")];
  const out = apply(list, resolveDrop(list, "a", "x", "after")!.patches);
  assert.deepEqual(ids(out, "F"), ["x", "a", "y"]);
});

test("drops that aren't allowed give nothing", () => {
  const list = [folder("F"), folder("G", "F"), node("a"), node("p", null, { pinned: true })];
  assert.equal(resolveDrop(list, "a", "a", "before"), null);
  assert.equal(resolveDrop(list, "a", "other", "before"), null);
  assert.equal(resolveDrop(list, "a", "p", "before"), null); // unpinned onto the pinned area
  assert.equal(resolveDrop(list, "p", "a", "after"), null); // pinned onto the unpinned area
  assert.equal(resolveDrop(list, "a", "p", "inside"), null); // a note isn't a destination
  assert.equal(resolveDrop(list, "F", "G", "inside"), null); // a folder into its own child
});

test("the order is the same however the nodes are listed", () => {
  const list = [node("a"), node("b"), node("c", null, { order: 5 }), node("d", null, { order: 5 })];
  const forward = [...list].sort(byDisplayOrder).map((n) => n.id);
  const backward = [...list].reverse().sort(byDisplayOrder).map((n) => n.id);
  assert.deepEqual(forward, backward);
  assert.ok(GAP > 0);
});
