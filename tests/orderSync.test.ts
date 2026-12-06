import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createNode, listNodes, updateNode } from "../src/lib/drive/drive";
import { parseCreate, parseUpdate } from "../src/lib/drive/http";
import { applyPatches, planPlacement, planSort, siblingsOf } from "../src/lib/order";
import { pullFromDrive, pushToDrive } from "../src/lib/sync/engine";
import type { WorkspaceNode } from "../src/lib/types";
import { FakeDrive, device, mk } from "./helpers";

type Dev = ReturnType<typeof device>;
const names = (d: Dev, parentId: string | null = null) => siblingsOf(d.state.nodes, parentId).map((n) => n.name);
let stamp = 5_000_000;
/** Makes a move on a device the way the app does: patches stamped as edited. */
const place = (d: Dev, id: string, parentId: string | null, beforeId: string | null) => {
  const patches = planPlacement(d.state.nodes, id, { parentId, beforeId });
  assert.ok(patches, "move should be possible");
  d.state.nodes = applyPatches(d.state.nodes, patches, ++stamp);
};
const seeded = async () => {
  const drive = new FakeDrive();
  const A = device(drive, "devA", ["a", "b", "c", "d"].map((x) => ({ ...mk(x, "doc", null, x.toUpperCase(), `<p>${x}</p>`), createdAt: 1_700_000_000_000 + x.charCodeAt(0) })));
  await pushToDrive(A.env);
  const B = device(drive, "devB");
  await pullFromDrive(B.env);
  return { drive, A, B };
};

test("notes nobody has moved arrive in creation order", async () => {
  const { B } = await seeded();
  assert.deepEqual(names(B), ["A", "B", "C", "D"]);
  assert.ok(B.state.nodes.every((n) => n.order === undefined));
});

test("a move on one device shows on the other after a sync", async () => {
  const { A, B } = await seeded();
  place(A, "d", null, "b");
  await pushToDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(A), ["A", "D", "B", "C"]);
  assert.deepEqual(names(B), ["A", "D", "B", "C"]);
});

test("moves of different notes on two devices merge cleanly", async () => {
  const { A, B } = await seeded();
  place(A, "d", null, "a"); // A: D A B C
  place(B, "a", null, null); // B: B C D A
  await pushToDrive(A.env);
  await pushToDrive(B.env);
  await pullFromDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(A), names(B));
  assert.equal(names(A).length, 4);
  // Each move was made independently, so both of them show in the result.
  const result = names(A);
  assert.ok(result.indexOf("D") < result.indexOf("B"), "D moved to the front");
  assert.ok(result.indexOf("A") > result.indexOf("C"), "A moved to the back");
});

test("if two devices move the very same note, the later sync wins and both end up the same", async () => {
  const { A, B } = await seeded();
  place(A, "b", null, null); // A: A C D B
  await pushToDrive(A.env);
  place(B, "b", null, "a"); // B: B A C D
  await pushToDrive(B.env);
  await pullFromDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(A), names(B));
  assert.equal(names(A).length, 4);
  assert.equal(new Set(A.state.nodes.map((n) => n.id)).size, 4);
});

test("a whole folder sorted on one device arrives sorted on the other", async () => {
  const { A, B } = await seeded();
  const patches = planSort(A.state.nodes, null, "za")!;
  A.state.nodes = applyPatches(A.state.nodes, patches, ++stamp);
  await pushToDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(B), ["D", "C", "B", "A"]);
});

test("moving a note into a folder on one device shows on the other, at the end", async () => {
  const drive = new FakeDrive();
  const A = device(drive, "devA", [mk("F", "folder", null, "Folder"), mk("x", "doc", "F", "X", "<p>x</p>"), mk("n", "doc", null, "N", "<p>n</p>")]);
  await pushToDrive(A.env);
  const B = device(drive, "devB");
  await pullFromDrive(B.env);
  place(A, "n", "F", null);
  await pushToDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(B, "F"), ["X", "N"]);
  assert.deepEqual(names(B), ["Folder"]);
});

test("a move made offline is kept and sent when the connection returns", async () => {
  const { A, B } = await seeded();
  place(A, "c", null, "a"); // not pushed yet, like being offline
  assert.deepEqual(names(A), ["C", "A", "B", "D"]);
  await pullFromDrive(A.env); // nothing changed remotely: our move must survive
  assert.deepEqual(names(A), ["C", "A", "B", "D"]);
  await pushToDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(B), ["C", "A", "B", "D"]);
});

test("a note created after a reorder goes to the end on every device", async () => {
  const { A, B } = await seeded();
  place(A, "d", null, "a");
  await pushToDrive(A.env);
  const fresh: WorkspaceNode = { ...mk("e", "doc", null, "E", "<p>e</p>"), createdAt: 1_700_000_999_999 };
  A.state.nodes = [...A.state.nodes, fresh];
  await pushToDrive(A.env);
  await pullFromDrive(B.env);
  assert.deepEqual(names(B), ["D", "A", "B", "C", "E"]);
});

// ---- the Drive side
const realFetch = globalThis.fetch;
const calls: { method: string; url: string; body?: string }[] = [];
let reply: unknown = {};
const mock = () => {
  calls.length = 0;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url: String(url), body: init.body as string | undefined });
    return new Response(JSON.stringify(reply));
  }) as typeof fetch;
};
afterEach(() => { globalThis.fetch = realFetch; });

test("a position is saved in Drive's app properties and read back", async () => {
  mock();
  reply = { id: "N1", modifiedTime: "T1" };
  await updateNode("tok", "ROOT", "N1", { order: 1700000000500.5 });
  assert.match(calls[0].body!, /"order":"1700000000500.5"/);

  mock();
  reply = { files: [] };
  await createNode("tok", "ROOT", { localId: "abc", kind: "doc", name: "X", favorite: false, order: 2000, createdAt: 1, parentDriveId: null, content: "" });
  assert.match(calls.at(-1)!.body!, /"order":"2000"/);

  mock();
  reply = { files: [
    { id: "a", name: "A", mimeType: "text/html", parents: ["ROOT"], modifiedTime: "2026-01-01T00:00:00Z", appProperties: { order: "1500.25" } },
    { id: "b", name: "B", mimeType: "text/html", parents: ["ROOT"], modifiedTime: "2026-01-01T00:00:00Z" },
    { id: "c", name: "C", mimeType: "text/html", parents: ["ROOT"], modifiedTime: "2026-01-01T00:00:00Z", appProperties: { order: "banana" } },
    { id: "d", name: "D", mimeType: "text/html", parents: ["ROOT"], modifiedTime: "2026-01-01T00:00:00Z", appProperties: { order: "1e300" } },
  ] };
  assert.deepEqual((await listNodes("tok", "ROOT")).map((n) => [n.id, n.order]), [["a", 1500.25], ["b", undefined], ["c", undefined], ["d", undefined]]);
});

test("position requests from the browser are checked", () => {
  const base = { localId: "a1", kind: "doc", name: "N", favorite: false, createdAt: 5, parentDriveId: null, content: "" };
  assert.equal(parseCreate({ ...base, order: 3000 })!.order, 3000);
  assert.equal(parseCreate(base)!.order, undefined);
  assert.equal(parseCreate({ ...base, order: "5" }), null);
  assert.equal(parseCreate({ ...base, order: Infinity }), null);
  assert.equal(parseCreate({ ...base, order: 1e20 }), null);
  assert.equal(parseUpdate({ order: -4.5 })!.order, -4.5);
  assert.equal(parseUpdate({ order: "x" }), null);
  assert.equal(parseUpdate({ order: NaN }), null);
});
