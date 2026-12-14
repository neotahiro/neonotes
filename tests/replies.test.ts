import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_REPLIES, parseReplies } from "../src/lib/editor/replies.ts";

test("replies are read from stored text and junk is ignored", () => {
  const good = [{ id: "r1", text: "Agreed", created: 5 }, { id: "bad id!", text: "x", created: 1 }, { id: "r2", text: "  ", created: 1 }, { id: "r3", text: "Later", created: "x" }, null, 7];
  const out = parseReplies(JSON.stringify(good));
  assert.deepEqual(out.map((r) => r.id), ["r1", "r3"]);
  assert.equal(out[1].created, 0);
  assert.deepEqual(parseReplies("not json"), []);
  assert.deepEqual(parseReplies(undefined), []);
  assert.deepEqual(parseReplies({ a: 1 }), []);
  assert.equal(parseReplies(Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, text: "t", created: 1 }))).length, MAX_REPLIES);
});
