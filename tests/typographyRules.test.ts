import assert from "node:assert/strict";
import { test } from "node:test";
import { ARROW_LEFT, ARROW_RIGHT, QUOTE, THREE_DOTS, smartQuote } from "../src/lib/editor/typographyRules";

test("a double quote opens at the start, after a space, a bracket or a dash", () => {
  for (const before of ["", " ", "(", "[", "—", "–", "-", "“", "\n"]) assert.equal(smartQuote('"', before), "“", JSON.stringify(before));
});

test("a double quote closes after a letter, a number or punctuation", () => {
  for (const before of ["a", "Z", "9", ".", ",", "!", "?", "ई"]) assert.equal(smartQuote('"', before), "”", before);
});

test("single quotes follow the same rule, so apostrophes come out right", () => {
  assert.equal(smartQuote("'", ""), "‘");
  assert.equal(smartQuote("'", " "), "‘");
  assert.equal(smartQuote("'", "n"), "’"); // don't
  assert.equal(smartQuote("'", "t"), "’"); // it's
  assert.equal(smartQuote("'", "."), "’");
});

test("the patterns only match at the very end of what was typed", () => {
  assert.ok(THREE_DOTS.test("wait..."));
  assert.ok(!THREE_DOTS.test("wait.."));
  assert.ok(!THREE_DOTS.test("wait... more"));
  assert.ok(ARROW_RIGHT.test("a ->"));
  assert.ok(ARROW_LEFT.test("a <-"));
  assert.ok(!ARROW_RIGHT.test("a -> b"));
  assert.ok(QUOTE.test('say "'));
  assert.ok(QUOTE.test("it'"));
  assert.ok(!QUOTE.test("plain"));
});
