import assert from "node:assert/strict";
import { test } from "node:test";
import { collectMatches, findInText, MAX_MATCHES, type DocNodeLike, type FindOptions } from "../src/lib/editor/findMatches";

const opts = (query: string, extra: Partial<FindOptions> = {}): FindOptions => ({ query, matchCase: false, wholeWord: false, ...extra });
const starts = (text: string, o: FindOptions) => findInText(text, o).map((m) => m.start);

// A tiny stand-in for a ProseMirror document, with the same position rules:
// text counts one per character, a leaf counts one, and a block counts its content plus two.
interface Fake extends DocNodeLike {
  size: number;
  content: Fake[];
}
function mk(isTextblock: boolean, isText: boolean, text: string | null, content: Fake[]): Fake {
  const isLeaf = !isText && !isTextblock && content.length === 0;
  const size = isText ? (text ?? "").length : isLeaf ? 1 : content.reduce((n, c) => n + c.size, 0) + 2;
  return {
    isTextblock,
    isText,
    text,
    size,
    content,
    descendants(callback) {
      const walk = (children: Fake[], base: number) => {
        let pos = base;
        for (const child of children) {
          const keep = callback(child, pos);
          if (keep !== false && child.content.length) walk(child.content, pos + 1);
          pos += child.size;
        }
      };
      walk(content, 0);
    },
  };
}
const text = (t: string) => mk(false, true, t, []);
const leaf = () => mk(false, false, null, []);
const para = (...kids: Fake[]) => mk(true, false, null, kids);
const box = (...kids: Fake[]) => mk(false, false, null, kids);
const doc = (...blocks: Fake[]) => mk(false, false, null, blocks);

test("finds every match, ignoring capitals by default", () => {
  assert.deepEqual(starts("Cat cat CAT", opts("cat")), [0, 4, 8]);
});

test("match case only finds the exact capitals", () => {
  assert.deepEqual(starts("Cat cat CAT", opts("cat", { matchCase: true })), [4]);
});

test("whole word skips matches inside longer words", () => {
  assert.deepEqual(starts("art start art.", opts("art", { wholeWord: true })), [0, 10]);
  assert.deepEqual(starts("art start art.", opts("art")), [0, 6, 10]);
});

test("whole word treats other-script letters and marks as part of a word", () => {
  assert.deepEqual(starts("café cafés", opts("café", { wholeWord: true })), [0]);
  assert.deepEqual(starts("नमस्ते नमस्तेहरू", opts("नमस्ते", { wholeWord: true })), [0]);
});

test("whole word only checks the sides of the query that are letters or numbers", () => {
  assert.deepEqual(starts("C++ and C+++", opts("C++", { wholeWord: true })), [0, 8]);
});

test("characters with a meaning in patterns are searched as plain text", () => {
  assert.deepEqual(starts("a.b a-b (a)", opts("a.b")), [0]);
  assert.deepEqual(starts("1+1=2 [x] $5", opts("[x]")), [6]);
  assert.deepEqual(starts("what? what", opts("what?")), [0]);
});

test("matches do not overlap", () => {
  assert.deepEqual(starts("aaaa", opts("aa")), [0, 2]);
});

test("an empty query finds nothing", () => {
  assert.deepEqual(findInText("anything", opts("")), []);
});

test("matches are capped", () => {
  assert.equal(findInText("a".repeat(MAX_MATCHES + 50), opts("a")).length, MAX_MATCHES);
});

test("a match gets the right positions in the document", () => {
  // doc: <p>Hello world</p><p>say hello</p>   positions: first p at 0 (content 1..12), second p at 13 (content 14..)
  const d = doc(para(text("Hello world")), para(text("say hello")));
  assert.deepEqual(collectMatches(d, opts("hello")), [
    { from: 1, to: 6 },
    { from: 18, to: 23 },
  ]);
});

test("a word split by formatting is still found, with the full range", () => {
  // <p>he<b>llo</b> there</p>: three text pieces in one line
  const d = doc(para(text("he"), text("llo"), text(" there")));
  assert.deepEqual(collectMatches(d, opts("hello")), [{ from: 1, to: 6 }]);
});

test("a match cannot reach across a link, footnote or other non-text item", () => {
  const d = doc(para(text("he"), leaf(), text("llo")));
  assert.deepEqual(collectMatches(d, opts("hello")), []);
  // the text after the item is still positioned correctly: "he"=1..3, leaf=3..4, "llo"=4..7
  assert.deepEqual(collectMatches(d, opts("llo")), [{ from: 4, to: 7 }]);
});

test("lines inside lists and tables are searched", () => {
  // doc > box(list-like) > para: block at 0, para at 1, text from 2
  const d = doc(box(para(text("one cat")), para(text("two cats"))));
  assert.deepEqual(collectMatches(d, opts("cat")), [
    { from: 6, to: 9 },
    { from: 15, to: 18 },
  ]);
});
