import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHtml, textOf } from "../src/lib/export/htmlTree";
import { noteToText } from "../src/lib/export/noteText";

const md = (content: string, name = "T") => noteToText({ name, content }, "md");
const txt = (content: string, name = "T") => noteToText({ name, content }, "text");

test("the reader understands tags, attributes, entities and comments", () => {
  const tree = parseHtml('<!--x--><p class="a" data-x=\'1>2\'>Tom &amp; Jerry &#8212; &mdash;<br>ok</p>');
  assert.equal(tree.length, 1);
  const p = tree[0] as { tag: string; attrs: Record<string, string> };
  assert.equal(p.tag, "p");
  assert.equal(p.attrs["data-x"], "1>2");
  assert.equal(textOf(tree[0]), "Tom & Jerry — —\nok");
});

test("unclosed and stray tags do not break the reader", () => {
  assert.equal(textOf({ type: "element", tag: "x", attrs: {}, children: parseHtml("<p>a<b>b</p><i>c") }), "abc");
  assert.equal(textOf({ type: "element", tag: "x", attrs: {}, children: parseHtml("1 < 2 and <") }), "1 < 2 and <");
});

test("markdown: title, paragraphs, headings and marks", () => {
  const out = md("<h2>Part</h2><p>Some <strong>bold</strong>, <em>italic</em>, <s>gone</s> and <code>x_1</code>.</p><p></p><p>Next</p>", "My note");
  assert.equal(out, "# My note\n\n## Part\n\nSome **bold**, *italic*, ~~gone~~ and `x_1`.\n\nNext\n");
});

test("markdown: spaces stay outside the markers", () => {
  assert.equal(md("<p>a<strong> bold </strong>b</p>"), "# T\n\na **bold** b\n");
});

test("markdown: special characters are escaped in text but not in code", () => {
  assert.equal(md("<p>2 * 3 [x] _a_ &lt;b&gt;</p>"), "# T\n\n2 \\* 3 \\[x\\] \\_a\\_ \\<b>\n");
});

test("markdown: lists, numbers, nesting and tasks", () => {
  const out = md(
    '<ul><li><p>One</p><ul><li><p>Inner</p></li></ul></li><li><p>Two</p></li></ul>' +
      '<ol start="3"><li><p>Three</p></li><li><p>Four</p></li></ol>' +
      '<ul data-type="taskList"><li data-checked="true"><label><input type="checkbox"><span></span></label><div><p>Done</p></div></li><li data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Todo</p></div></li></ul>',
  );
  assert.equal(out, "# T\n\n- One\n  - Inner\n- Two\n\n3. Three\n4. Four\n\n- [x] Done\n- [ ] Todo\n");
});

test("markdown: links, note links, quotes, dividers and code blocks", () => {
  const out = md(
    '<p>See <a href="https://x.org/a b">site</a> and <span class="note-link" data-note-link="abc">Other note</span>.</p>' +
      "<blockquote><p>Wise</p><p>words</p></blockquote><hr>" +
      '<pre><code class="language-js">let a = 1;\nlet b = `2`;</code></pre>',
  );
  assert.equal(out, "# T\n\nSee [site](https://x.org/a%20b) and [[Other note]].\n\n> Wise\n>\n> words\n\n---\n\n```js\nlet a = 1;\nlet b = `2`;\n```\n");
});

test("markdown: tables get a header row and escape pipes", () => {
  const out = md("<table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1|2</p></td><td><p></p></td></tr></tbody></table>");
  assert.equal(out, "# T\n\n| A | B |\n| --- | --- |\n| 1\\|2 |  |\n");
});

test("pictures become a placeholder with their caption, and footnotes become numbered notes", () => {
  const out = md(
    '<figure data-note-image="' + "a".repeat(32) + '"><img src="/api/drive/image?id=x" alt="A cat"><figcaption>On the sofa</figcaption></figure>' +
      '<p>Fact<sup class="footnote-ref" data-footnote-id="f1" data-footnote="Source: book"></sup> and more<sup data-footnote-id="f2" data-footnote="Another"></sup></p>',
  );
  assert.equal(out, "# T\n\n*[Picture: A cat — On the sofa]*\n\nFact[^1] and more[^2]\n\n[^1]: Source: book\n[^2]: Another\n");
});

test("hidden settings are not exported, but tags are", () => {
  const out = md('<!--neonotes:{"tags":["rain","big city"]}--><p>Hi</p>');
  assert.ok(!out.includes("neonotes"));
  assert.match(out, /Tags: #rain #big-city/);
});

test("plain text: just the words, laid out simply", () => {
  const out = txt(
    '<h1>Head</h1><p>A <strong>bold</strong> <a href="https://x.org">site</a> *star*</p><ul><li><p>One</p></li></ul><hr>' +
      '<table><tr><td><p>a</p></td><td><p>b</p></td></tr></table><p>Note<sup data-footnote-id="f" data-footnote="Why"></sup></p>',
    "Title",
  );
  assert.equal(out, "Title\n\nHead\n\nA bold site (https://x.org) *star*\n\n• One\n\n* * *\n\na\tb\n\nNote[1]\n\nNotes\n1. Why\n");
});

test("an empty note still exports its title", () => {
  assert.equal(md("", ""), "# Untitled\n");
  assert.equal(txt("", ""), "Untitled\n");
});

test("non-English text and line breaks come through", () => {
  assert.equal(md("<p>नमस्ते<br>दुनिया</p>"), "# T\n\nनमस्ते  \nदुनिया\n");
});

import { exportFileName, standalonePage, toBase64 } from "../src/lib/export/exportNote";

test("export file names are safe and keep the title", () => {
  assert.equal(exportFileName('Plan: "A/B"', "md"), "Plan A B.md");
  assert.equal(exportFileName("", "txt"), "Untitled.txt");
});

test("base64 matches the standard result, also for big inputs", () => {
  assert.equal(toBase64(new TextEncoder().encode("hello")), "aGVsbG8=");
  const big = Uint8Array.from({ length: 200_000 }, (_, i) => i % 256);
  assert.equal(toBase64(big), Buffer.from(big).toString("base64"));
});

test("the web page export embeds pictures and counts the ones it could not get", async () => {
  const A = "a".repeat(32), B = "b".repeat(32);
  const fig = (id: string) => `<figure data-note-image="${id}"><img src="/api/drive/image?id=${id}" alt=""></figure>`;
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1]);
  const { html, missing } = await standalonePage({ name: "N", content: fig(A) + fig(B) }, async (id) => (id === A ? { bytes: png } : null));
  assert.equal(missing, 1);
  assert.match(html, /src="data:image\/png;base64,iVBORw0KGgo/);
  assert.match(html, new RegExp(`src="/api/drive/image\\?id=${B}"`));
});
