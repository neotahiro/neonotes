import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanAlign, cleanBlur, cleanDimension, cleanId, cleanSize, cleanText } from "../src/lib/images/attrs";

test("only a real picture id is accepted", () => {
  assert.equal(cleanId("a".repeat(32)), "a".repeat(32));
  for (const bad of ["", "A".repeat(32), "a".repeat(31), "../../x", "a".repeat(32) + "\"", null, undefined, 5]) assert.equal(cleanId(bad), null);
});

test("sizes and alignments fall back to sensible choices", () => {
  assert.equal(cleanSize("l"), "l");
  assert.equal(cleanSize("full"), "full");
  assert.equal(cleanSize("huge"), "m");
  assert.equal(cleanSize(undefined), "m");
  assert.equal(cleanAlign("right"), "right");
  assert.equal(cleanAlign("justify"), "center");
});

test("a picture's dimensions must be believable", () => {
  assert.equal(cleanDimension("1600", 1), 1600);
  assert.equal(cleanDimension(800, 1), 800);
  for (const bad of ["0", "-5", "1.5", "99999", "abc", "", null, NaN, Infinity]) assert.equal(cleanDimension(bad, 77), 77);
});

test("the blurry preview must be a small image data address and nothing else", () => {
  const ok = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  assert.equal(cleanBlur(ok), ok);
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "https://evil.example/x.jpg",
    'data:image/jpeg;base64,AAAA" onerror="alert(1)',
    "data:image/jpeg;base64," + "A".repeat(2000),
    "",
    null,
  ]) assert.equal(cleanBlur(bad), "");
});

test("captions and descriptions are plain, tidy, short text", () => {
  assert.equal(cleanText("  A   walk\n by the\tlake ", 100), "A walk by the lake");
  assert.equal(cleanText("x".repeat(900), 300).length, 300);
  assert.equal(cleanText("bell\u0007 and null\u0000 gone", 100), "bell and null gone");
  assert.equal(cleanText(42, 100), "");
  assert.equal(cleanText(null, 100), "");
});
