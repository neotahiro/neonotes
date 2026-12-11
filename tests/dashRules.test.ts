import assert from "node:assert/strict";
import { test } from "node:test";
import { EM_DASH, EM_DASH_THEN_DASH, TWO_DASHES } from "../src/lib/editor/dashRules";

test("two dashes at the end of the typed text are matched", () => {
  assert.ok(TWO_DASHES.test("--"));
  assert.ok(TWO_DASHES.test("hello--"));
  assert.ok(TWO_DASHES.test("hello --"));
});

test("a single dash is not matched", () => {
  assert.ok(!TWO_DASHES.test("-"));
  assert.ok(!TWO_DASHES.test("hello-"));
  assert.ok(!TWO_DASHES.test("--hello"));
});

test("replacing the match gives an em dash", () => {
  assert.equal("wait--".replace(TWO_DASHES, EM_DASH), "wait—");
});

test("a third dash after an em dash, alone on the line, is the divider pattern", () => {
  assert.ok(EM_DASH_THEN_DASH.test("—-"));
});

test("the divider pattern needs the em dash to start the line and nothing else there", () => {
  assert.ok(!EM_DASH_THEN_DASH.test("a—-"));
  assert.ok(!EM_DASH_THEN_DASH.test("—-a"));
  assert.ok(!EM_DASH_THEN_DASH.test("—"));
  assert.ok(!EM_DASH_THEN_DASH.test("---"));
});
