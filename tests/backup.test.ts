import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackup } from "../src/lib/backup/createBackup";
import { backupFolderName, imageIdsIn, noteHtml, notePaths, rewriteImageSources, safeName, type BackupNode } from "../src/lib/backup/layout";
import { createZip, crc32 } from "../src/lib/backup/zip";

// A tiny zip reader, to check what createZip wrote.
async function readZip(blob: Blob): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50, "end record");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50, "central record");
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.slice(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(local, true), 0x04034b50, "local header");
    const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(dataStart, dataStart + size);
    assert.equal(crc32(data), crc, `crc of ${name}`);
    out.set(name, data);
    at += 46 + nameLength;
  }
  return out;
}
const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("a zip can be read back, with unicode names and binary data", async () => {
  const binary = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256);
  const zip = await readZip(createZip([
    { path: "a/नमस्ते.txt", data: "hello" },
    { path: "b/pic.bin", data: binary },
    { path: "empty.txt", data: "" },
  ]));
  assert.deepEqual([...zip.keys()], ["a/नमस्ते.txt", "b/pic.bin", "empty.txt"]);
  assert.equal(text(zip.get("a/नमस्ते.txt")), "hello");
  assert.deepEqual(zip.get("b/pic.bin"), binary);
  assert.equal(zip.get("empty.txt")?.length, 0);
});

test("an empty zip is still a valid zip", async () => {
  assert.equal((await readZip(createZip([]))).size, 0);
});

test("safe names drop characters that files can't have", () => {
  assert.equal(safeName('Plan: "A/B" <draft>?'), "Plan A B draft");
  assert.equal(safeName("  trailing dots... "), "trailing dots");
  assert.equal(safeName(""), "Untitled");
  assert.equal(safeName("***"), "Untitled");
  assert.equal(safeName("CON"), "CON_");
  assert.equal(safeName("नमस्ते दुनिया"), "नमस्ते दुनिया");
  assert.equal(Array.from(safeName("x".repeat(300))).length, 80);
});

const node = (id: string, kind: "doc" | "folder", name: string, parentId: string | null, createdAt = 1, content = ""): BackupNode => ({
  id, kind, name, parentId, content, createdAt, updatedAt: createdAt,
});

test("notes follow the folders, and clashing names get a number", () => {
  const paths = notePaths([
    node("f1", "folder", "Drafts", null, 1),
    node("n1", "doc", "Rain", "f1", 2),
    node("n2", "doc", "rain", "f1", 3),
    node("n3", "doc", "", null, 4),
    node("n4", "doc", "Rain", "f1", 5),
  ]);
  assert.equal(paths.get("n1"), "Notes/Drafts/Rain.html");
  assert.equal(paths.get("n2"), "Notes/Drafts/rain (2).html");
  assert.equal(paths.get("n4"), "Notes/Drafts/Rain (3).html");
  assert.equal(paths.get("n3"), "Notes/Untitled.html");
});

test("a note whose folder is missing goes to the top level", () => {
  assert.equal(notePaths([node("n", "doc", "Lost", "gone")]).get("n"), "Notes/Lost.html");
});

test("folders inside each other in a loop do not lose their notes", () => {
  const paths = notePaths([node("a", "folder", "A", "b"), node("b", "folder", "B", "a"), node("n", "doc", "Kept", "a")]);
  assert.equal(paths.get("n"), "Notes/Recovered/Kept.html");
});

const ID1 = "a".repeat(32);
const ID2 = "b".repeat(32);
const figure = (id: string) => `<figure data-note-image="${id}" data-w="10" data-h="10"><img src="/api/drive/image?id=${id}" alt=""></figure>`;

test("picture ids are found once each", () => {
  assert.deepEqual(imageIdsIn(`<p>x</p>${figure(ID1)}${figure(ID2)}${figure(ID1)}`), [ID1, ID2]);
  assert.deepEqual(imageIdsIn("<p>none</p>"), []);
});

test("pictures point at the Images folder, as far up as the note is deep", () => {
  const html = figure(ID1);
  assert.match(rewriteImageSources(html, 1, () => `${ID1}.png`), new RegExp(`src="\\.\\./Images/${ID1}\\.png"`));
  assert.match(rewriteImageSources(html, 3, () => `${ID1}.png`), new RegExp(`src="\\.\\./\\.\\./\\.\\./Images/${ID1}\\.png"`));
  assert.equal(rewriteImageSources(html, 1, () => null), html); // a picture that is missing is left alone
});

test("a note page has its title, tags and text, but not the hidden settings", () => {
  const page = noteHtml(
    { name: 'Rain & "wind"', content: '<!--neonotes:{"tags":["monsoon","patan"]}--><p>Hello</p>' },
    (h) => h,
  );
  assert.match(page, /<title>Rain &amp; &quot;wind&quot;<\/title>/);
  assert.match(page, /<p>Hello<\/p>/);
  assert.match(page, /#monsoon/);
  assert.ok(!page.includes("neonotes:"), "settings comment is removed");
});

test("the backup folder is named by the date", () => {
  assert.equal(backupFolderName(new Date(2026, 11, 5)), "NeoNotes backup 2026-12-05");
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);

test("a backup holds the notes, the pictures and a full data file", async () => {
  const nodes = [
    node("f1", "folder", "Drafts", null, 1),
    node("n1", "doc", "Rain", "f1", 2, `<!--neonotes:{"tags":["a"]}-->${figure(ID1)}<p>Hi</p>`),
    node("n2", "doc", "Wind", null, 3, `${figure(ID2)}`),
  ];
  const seen: string[] = [];
  const result = await createBackup({
    nodes,
    now: new Date(2026, 11, 12, 9, 30),
    fetchImage: async (id) => (id === ID1 ? { bytes: PNG } : null),
    onProgress: (p) => seen.push(`${p.stage}:${p.done}/${p.total}`),
  });
  assert.equal(result.fileName, "NeoNotes backup 2026-12-12.zip");
  assert.deepEqual({ notes: result.notes, folders: result.folders, pictures: result.pictures, missing: result.missing }, { notes: 2, folders: 1, pictures: 1, missing: [ID2] });

  const zip = await readZip(result.blob);
  const root = "NeoNotes backup 2026-12-12";
  assert.ok(zip.has(`${root}/README.txt`));
  assert.ok(zip.has(`${root}/Missing pictures.txt`));
  assert.match(text(zip.get(`${root}/Missing pictures.txt`)), new RegExp(ID2));
  assert.deepEqual(zip.get(`${root}/Images/${ID1}.png`), PNG);

  const rain = text(zip.get(`${root}/Notes/Drafts/Rain.html`));
  assert.match(rain, new RegExp(`src="\\.\\./\\.\\./Images/${ID1}\\.png"`));
  const wind = text(zip.get(`${root}/Notes/Wind.html`));
  assert.match(wind, new RegExp(`/api/drive/image\\?id=${ID2}`)); // the missing picture keeps its address

  const data = JSON.parse(text(zip.get(`${root}/neonotes-backup.json`)));
  assert.equal(data.app, "NeoNotes");
  assert.equal(data.nodes.length, 3);
  assert.equal(data.nodes.find((n: { id: string }) => n.id === "n1").content, nodes[1].content); // exact, with its settings
  assert.deepEqual(data.images, [{ id: ID1, file: `Images/${ID1}.png`, mime: "image/png" }]);
  assert.deepEqual(data.missingImages, [ID2]);
  assert.deepEqual(seen.filter((s) => s.startsWith("pictures")), ["pictures:0/2", "pictures:1/2", "pictures:2/2"]);
});

test("a picture that fails to load, or is not a picture, is listed instead of stopping the backup", async () => {
  const nodes = [node("n", "doc", "Mixed", null, 1, `${figure(ID1)}${figure(ID2)}`)];
  const result = await createBackup({
    nodes,
    fetchImage: async (id) => {
      if (id === ID1) throw new Error("offline");
      return { bytes: new TextEncoder().encode("this is not a picture at all") };
    },
  });
  assert.equal(result.pictures, 0);
  assert.deepEqual(result.missing, [ID1, ID2]);
  assert.ok((await readZip(result.blob)).size >= 3);
});

test("a backup with no notes still works", async () => {
  const result = await createBackup({ nodes: [], fetchImage: async () => null });
  assert.equal(result.notes, 0);
  assert.ok((await readZip(result.blob)).has("NeoNotes backup " + result.fileName.slice(16, 26) + "/neonotes-backup.json"));
});

import { footnotesToHtml } from "../src/lib/backup/layout";

test("footnote marks are numbered and listed on a standalone page", () => {
  const out = footnotesToHtml('<p>A<sup class="footnote-ref" data-footnote-id="x" data-footnote="One &amp; two"></sup>B</p>');
  assert.match(out, /<sup><a href="#note-1" id="ref-1">1<\/a><\/sup>/);
  assert.match(out, /<li id="note-1">One &amp; two /);
  assert.equal(footnotesToHtml("<p>none</p>"), "<p>none</p>");
});
