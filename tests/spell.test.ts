import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createChecker } from "../src/lib/spell/checker.ts";
import { checkableTokens } from "../src/lib/spell/tokens.ts";
import { findMisspellings, type SpellNodeLike } from "../src/lib/spell/doc.ts";

const checker = createChecker(readFileSync(new URL("../public/dict/en-us-1.txt", import.meta.url), "utf8"));
const words = (t: string) => checkableTokens(t).map((x) => x.word);

test("tokens skip addresses, tags, acronyms, mixed case, single letters", () => {
  assert.deepEqual(words("see https://example.com/abc and a@b.com now"), ["see", "and", "now"]);
  assert.deepEqual(words("#tag NASA iPhone McDonald x hello"), ["hello"]);
  assert.deepEqual(words("don’t well-known file.txt"), ["don’t", "well-known"]);
  assert.deepEqual(words("नमस्ते word"), ["word"]);
});

test("isCorrect rules", () => {
  for (const w of ["running", "don’t", "Paris", "The", "well-known", "Alice's", "dogs"]) assert.ok(checker.isCorrect(w), w);
  for (const w of ["teh", "definately", "colour", "paris"]) assert.ok(!checker.isCorrect(w), w);
});

test("suggestions", () => {
  assert.ok(checker.suggest("teh").includes("the"));
  assert.ok(checker.suggest("recieve").includes("receive"));
  assert.ok(checker.suggest("definately").includes("definitely"));
  assert.equal(checker.suggest("Teh")[0], "The");
});

test("personal and ignored words", () => {
  const c = createChecker("hello\nworld\n");
  assert.ok(!c.isCorrect("Zorblax"));
  c.setPersonal(["zorblax"]);
  assert.ok(c.isCorrect("Zorblax"));
  c.ignore("flib");
  assert.ok(c.isCorrect("FLIB".toLowerCase()));
});

function fakeDoc(blocks: { code?: boolean; parts: [string, string[]?][] }[]): SpellNodeLike {
  let pos = 0;
  const mk = (b: (typeof blocks)[number]): [SpellNodeLike, number] => {
    const start = pos;
    pos += 1;
    const kids = b.parts.map(([text, marks]) => {
      const p = pos;
      pos += text.length;
      return { n: { isTextblock: false, isText: true, text, type: { name: "text" }, marks: (marks ?? []).map((m) => ({ type: { name: m } })), descendants() {} } as SpellNodeLike, p };
    });
    pos += 1;
    const block: SpellNodeLike = {
      isTextblock: true, isText: false, type: { name: "p", spec: { code: b.code } },
      descendants(cb) { for (const k of kids) cb(k.n, k.p - start - 1); },
    };
    return [block, start];
  };
  const made = blocks.map(mk);
  return {
    isTextblock: false, isText: false, type: { name: "doc" },
    descendants(cb) { for (const [b, p] of made) cb(b, p); },
  };
}

test("doc scanning", () => {
  const doc = fakeDoc([
    { parts: [["I recieve ", undefined], ["teh", ["bold"]], [" mail", undefined]] },
    { code: true, parts: [["xyzzy", undefined]] },
    { parts: [["qwrty", ["link"]], [" ok ", undefined], ["bad", ["code"]]] },
    { parts: [["hel", undefined], ["lo wrold", ["bold"]]] },
  ]);
  const found = findMisspellings(doc, checker);
  assert.deepEqual(found.map((f) => f.word), ["recieve", "teh", "wrold"]);
  assert.deepEqual([found[0].from, found[0].to], [3, 10]);
  const skipCaret = findMisspellings(doc, checker, 13);
  assert.ok(!skipCaret.some((f) => f.word === "teh"));
});
