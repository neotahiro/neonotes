import assert from "node:assert/strict";
import { test } from "node:test";
import { pullFromDrive, pushToDrive } from "../src/lib/sync/engine";
import { isLiveSync, LIVE_KEY, setLiveSync } from "../src/lib/sync/live";
import { device, edit, FakeDrive, mk } from "./helpers";

test("a change from another device waits while you are typing, and arrives afterwards", async () => {
  const drive = new FakeDrive();
  const A = device(drive, "devA", [mk("n1", "doc", null, "Note", "<p>1</p>"), mk("n2", "doc", null, "Other", "<p>x</p>")]);
  await pushToDrive(A.env);
  const B = device(drive, "devB");
  await pullFromDrive(B.env);

  edit(A, "n1", { content: "<p>from A</p>" });
  edit(A, "n2", { content: "<p>y</p>" });
  await pushToDrive(A.env);

  let typing = true;
  const deferred: string[] = [];
  B.env.defer = (id) => { const busy = typing && id === "n1"; if (busy) deferred.push(id); return busy; };

  await pullFromDrive(B.env); // n1 is being typed in: held back; n2 comes through
  assert.equal(B.state.nodes.find((n) => n.id === "n1")!.content, "<p>1</p>");
  assert.equal(B.state.nodes.find((n) => n.id === "n2")!.content, "<p>y</p>");
  assert.deepEqual(B.state.refreshed, ["n2"]);
  assert.deepEqual(deferred, ["n1"]);

  typing = false;
  await pullFromDrive(B.env); // later: it arrives
  assert.equal(B.state.nodes.find((n) => n.id === "n1")!.content, "<p>from A</p>");
  assert.deepEqual(B.state.refreshed, ["n2", "n1"]);
  assert.equal(B.state.conflicts.length, 0);
});

test("new notes from another device are never held back", async () => {
  const drive = new FakeDrive();
  const A = device(drive, "devA", [mk("n1", "doc", null, "Note", "<p>1</p>")]);
  await pushToDrive(A.env);
  const B = device(drive, "devB");
  B.env.defer = () => true;
  await pullFromDrive(B.env);
  assert.equal(B.state.nodes.length, 1);
});

test("the live switch is on unless turned off", () => {
  const mem: Record<string, string> = {};
  const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
  assert.equal(isLiveSync(storage), true);
  setLiveSync(false, storage);
  assert.equal(mem[LIVE_KEY], "0");
  assert.equal(isLiveSync(storage), false);
  setLiveSync(true, storage);
  assert.equal(isLiveSync(storage), true);
});
