import { test } from "node:test";
import assert from "node:assert/strict";
import { noteToDocx, pictureIds, colorHex, fontName, emToHalfPoints, type DocxImage } from "../src/lib/export/docx.ts";
import { readZip } from "../src/lib/backup/zipRead.ts";

const dec = new TextDecoder();
async function build(content: string, images = new Map<string, DocxImage>(), name = "My note") {
  const r = noteToDocx({ name, content }, images);
  const files = await readZip(new Uint8Array(await r.blob.arrayBuffer()));
  const text = (p: string) => dec.decode(files.get(p));
  return { files, text, doc: text("word/document.xml"), missing: r.missingImages };
}
const ID = "a".repeat(32);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);

test("helpers", () => {
  assert.equal(colorHex("#abc"), "AABBCC");
  assert.equal(colorHex("rgb(255, 0, 16)"), "FF0010");
  assert.equal(colorHex("red"), undefined);
  assert.equal(fontName("var(--font-tinos)"), "Times New Roman");
  assert.equal(fontName("Georgia, serif"), "Georgia");
  assert.equal(emToHalfPoints("1.5em"), 33);
  assert.equal(emToHalfPoints("12px"), undefined);
  assert.deepEqual(pictureIds(`<figure data-note-image="${ID}"></figure><figure data-note-image="${ID}"></figure>`), [ID]);
});

test("package has the required parts", async () => {
  const { files } = await build("<p>Hi</p>");
  for (const p of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/settings.xml", "word/_rels/document.xml.rels"]) assert.ok(files.has(p), p);
  assert.ok(!files.has("word/footnotes.xml"));
});

test("text, formatting, headings, escaping", async () => {
  const { doc } = await build('<h2>Head &amp; <em>tail</em></h2><p>a <strong>b</strong> <u>c</u> <s>d</s> &lt;x&gt; <span style="font-family: var(--font-tinos); font-size: 1.5em; color: #ff0000">big</span> <mark data-color="#ffee00">hi</mark></p>', undefined, "T <1>");
  assert.match(doc, /<w:pStyle w:val="Title"\/>/);
  assert.match(doc, /T &lt;1&gt;/);
  assert.match(doc, /<w:pStyle w:val="Heading2"\/>/);
  assert.match(doc, /Head &amp; /);
  assert.match(doc, /<w:b\/>.*?>b</);
  assert.match(doc, /w:sz w:val="33"/);
  assert.match(doc, /Times New Roman/);
  assert.match(doc, /w:color w:val="FF0000"/);
  assert.match(doc, /w:fill="FFEE00"/);
  assert.match(doc, /&lt;x&gt;/);
});

test("alignment and indents, including hanging", async () => {
  const { doc } = await build('<p style="text-align: center">c</p><p data-indent="2">i</p><p data-indent-style="hanging">h</p><p data-indent-style="first" data-indent="1">f</p>');
  assert.match(doc, /<w:jc w:val="center"\/>/);
  assert.match(doc, /w:left="1440"/);
  assert.match(doc, /w:left="720" w:hanging="720"/);
  assert.match(doc, /w:left="720" w:firstLine="720"/);
});

test("lists: bullets, numbered restart, nested, checklist", async () => {
  const { doc, text } = await build(
    '<ul><li><p>a</p><ul><li><p>a1</p></li></ul></li></ul><ol start="3"><li><p>x</p></li></ol><ol><li><p>y</p></li></ol>' +
      '<ul data-type="taskList"><li data-checked="true"><p>done</p></li><li data-checked="false"><p>todo</p></li></ul>',
  );
  assert.match(doc, /<w:ilvl w:val="1"\/><w:numId w:val="1"\/>/);
  const nums = [...doc.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]);
  assert.ok(nums.includes("10") && nums.includes("11") && nums.includes("4") && nums.includes("3"));
  const numbering = text("word/numbering.xml");
  assert.match(numbering, /<w:num w:numId="10">.*?<w:startOverride w:val="3"\/>/);
  assert.match(numbering, /<w:num w:numId="11">/);
});

test("links become relationships; unsafe links stay plain text", async () => {
  const { doc, text } = await build('<p><a href="https://example.com/?a=1&amp;b=2">site</a> <a href="javascript:alert(1)">bad</a></p>');
  assert.match(doc, /<w:hyperlink r:id="rIdLink1"/);
  assert.equal((doc.match(/<w:hyperlink/g) ?? []).length, 1);
  assert.match(text("word/_rels/document.xml.rels"), /Target="https:\/\/example.com\/\?a=1&amp;b=2" TargetMode="External"/);
  assert.match(doc, />bad</);
});

test("footnotes become real Word footnotes", async () => {
  const { doc, text, files } = await build('<p>one<sup data-footnote-id="f1" data-footnote="The &amp; note"></sup> two<sup data-footnote-id="f2" data-footnote="Second"></sup></p>');
  assert.equal((doc.match(/<w:footnoteReference /g) ?? []).length, 2);
  assert.ok(files.has("word/footnotes.xml"));
  const fn = text("word/footnotes.xml");
  assert.match(fn, /w:id="1"/);
  assert.match(fn, /The &amp; note/);
  assert.match(text("word/settings.xml"), /footnotePr/);
  assert.match(text("[Content_Types].xml"), /footnotes\+xml/);
});

test("tables: header shading, colspan, rowspan", async () => {
  const { doc } = await build('<table><tr><th colspan="2">H</th></tr><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>');
  assert.match(doc, /<w:gridSpan w:val="2"\/>/);
  assert.match(doc, /w:fill="EDEDED"/);
  assert.match(doc, /<w:vMerge w:val="restart"\/>/);
  assert.match(doc, /<w:vMerge\/>/);
  assert.equal((doc.match(/<w:tr>/g) ?? []).length, 3);
});

test("pictures: embedded with caption; missing ones counted", async () => {
  const fig = (id: string) => `<figure data-note-image="${id}" data-size="s" data-align="left"><img src="/x" alt="A cat"><figcaption>Cat &amp; dog</figcaption></figure>`;
  const ok = await build(fig(ID), new Map([[ID, { bytes: PNG, ext: "png", width: 2000, height: 1000 }]]));
  assert.ok(ok.files.has("word/media/image1.png"));
  assert.match(ok.doc, /<wp:extent cx="2865755" cy="1432878"\/>/);
  assert.match(ok.doc, /descr="A cat"/);
  assert.match(ok.doc, /Cat &amp; dog/);
  assert.match(ok.text("word/_rels/document.xml.rels"), /rIdImg1.*media\/image1\.png/);
  const gone = await build(fig("b".repeat(32)));
  assert.equal(gone.missing, 1);
  assert.match(gone.doc, /\[Picture: A cat\]/);
});

test("settings marker and tags; spacing reaches the styles", async () => {
  const { doc, text } = await build('<!--neonotes:{"lh":2,"ps":1.5,"tags":["apa"]}--><p>x</p>');
  assert.doesNotMatch(doc, /neonotes/);
  assert.match(doc, /Tags: apa/);
  assert.match(text("word/styles.xml"), /w:line="400"/);
});
