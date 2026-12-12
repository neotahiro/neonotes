import assert from "node:assert/strict";
import { test } from "node:test";
import { INDENT_MAX, cleanIndent, indentCss, nextIndent } from "../src/lib/editor/indent";

test("indent goes up and down one step and stays between 0 and the maximum", () => {
  assert.equal(nextIndent(0, 1), 1);
  assert.equal(nextIndent(3, -1), 2);
  assert.equal(nextIndent(0, -1), 0);
  assert.equal(nextIndent(INDENT_MAX, 1), INDENT_MAX);
});

test("bad saved values count as no indent", () => {
  assert.equal(nextIndent(undefined, 1), 1);
  assert.equal(nextIndent("x", 1), 1);
  assert.equal(nextIndent(NaN, -1), 0);
  assert.equal(cleanIndent("3"), 3);
  assert.equal(cleanIndent("99"), INDENT_MAX);
  assert.equal(cleanIndent("-2"), 0);
  assert.equal(cleanIndent("abc"), 0);
  assert.equal(cleanIndent(null), 0);
  assert.equal(cleanIndent("2.6"), 3);
});

test("the css has one rule per step, scoped as asked", () => {
  const css = indentCss(".editor-prose");
  assert.equal(css.split("\n").length, INDENT_MAX);
  assert.match(css, /\.editor-prose \[data-indent="1"\] \{ margin-left: 2em; \}/);
  assert.match(css, new RegExp(`\\[data-indent="${INDENT_MAX}"\\] \\{ margin-left: ${INDENT_MAX * 2}em; \\}`));
});
