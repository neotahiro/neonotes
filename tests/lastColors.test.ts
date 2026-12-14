import assert from "node:assert/strict";
import { test } from "node:test";
import { getLastColor, setLastColor, subscribeLastColor } from "../src/lib/editor/lastColors.ts";

test("remembers the last colour per kind, ignores junk", () => {
  const mem: Record<string, string> = {};
  const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
  assert.equal(getLastColor("text", storage), null);
  let calls = 0;
  const off = subscribeLastColor(() => calls++);
  setLastColor("text", "#EF4444", storage);
  setLastColor("highlight", "#fde047", storage);
  setLastColor("text", "red; background:url(x)", storage);
  off();
  assert.equal(getLastColor("text", storage), "#ef4444");
  assert.equal(getLastColor("highlight", storage), "#fde047");
  assert.equal(calls, 2);
  mem["noenotes-last-text"] = "nonsense";
  assert.equal(getLastColor("text", storage), null);
});
