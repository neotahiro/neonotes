import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackup } from "../src/lib/backup/createBackup";
import { BackupError, parseBackup, planRestore, remapLinks, sha256Id } from "../src/lib/backup/restore";
import { createZip } from "../src/lib/backup/zip";
import { ZipError, readZip } from "../src/lib/backup/zipRead";

// A compressed zip made by a computer (Python): "a/नमस्ते.txt" and "b.bin".
const DEFLATED = "UEsDBBQAAAgIAEaFjF3BNwxAIwAAAHAXAAAYAAAAYS/gpKjgpK7gpLjgpY3gpKTgpYcudHh07cQxDQAACAMwK5gj4ViC/w8RvO3R6WRrbNu2bdu2bdv24wNQSwMEFAAAAAgARoWMXZ07zrtuAQAAACgAAAUAAABiLmJpbmNgZGJmYWVj5+Dk4ubh5eMXEBQSFhEVE5eQlJKWkZWTV1BUUlZRVVPX0NTS1tHV0zcwNDI2MTUzt7C0sraxtbN3cHRydnF1c/fw9PL28fXzDwgMCg4JDQuPiIyKjomNi09ITEpOSU1Lz8jMys7JzcsvKCwqLiktK6+orKquqa2rb2hsam5pbWvv6Ozq7unt658wcdLkKVOnTZ8xc9bsOXPnzV+wcNHiJUuXLV+xctXqNWvXrd+wcdPmLVu3bd+xc9fuPXv37T9w8NDhI0ePHT9x8tTpM2fPnb9w8dLlK1evXb9x89btO3fv3X/w8NHjJ0+fPX/x8tXrN2/fvf/w8dPnL1+/ff/x89fvP3///WcY9f+o/0f9P+r/Uf+P+n/U/6P+H/X/qP9H/T/q/1H/j/p/1P+j/h/1/6j/R/0/6v9R/4/6f9T/o/4f9f+o/0f9P+r/Uf+P+n/U/6P+H/X/qP9H/T/q/1H/j/p/CPofAFBLAQIUAxQAAAgIAEaFjF3BNwxAIwAAAHAXAAAYAAAAAAAAAAAAAACAAQAAAABhL+CkqOCkruCkuOCljeCkpOClhy50eHRQSwECFAMUAAAACABGhYxdnTvOu24BAAAAKAAABQAAAAAAAAAAAAAAgAFZAAAAYi5iaW5QSwUGAAAAAAIAAgB5AAAA6gEAAAAA";

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

async function pngWithId() {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 7, 8, 9]);
  return { png, id: await sha256Id(png) };
}
const figure = (id: string) => `<figure data-note-image="${id}"><img src="/api/drive/image?id=${id}" alt=""></figure>`;
const node = (id: string, kind: string, name: string, parentId: string | null, content = "", extra = {}) => ({
  id, kind, name, parentId, content, createdAt: 10, updatedAt: 20, favorite: false, ...extra,
});

test("a zip written by the app is read back, and so is a compressed one from a computer", async () => {
  const zip = await readZip(await bytesOf(createZip([{ path: "x/नमस्ते.txt", data: "hi" }, { path: "y.bin", data: Uint8Array.of(1, 2, 3) }])));
  assert.equal(text(zip.get("x/नमस्ते.txt")), "hi");
  assert.deepEqual(zip.get("y.bin"), Uint8Array.of(1, 2, 3));

  const deflated = await readZip(new Uint8Array(Buffer.from(DEFLATED, "base64")));
  assert.equal(text(deflated.get("a/नमस्ते.txt")), "hello ".repeat(1000));
  assert.equal(deflated.get("b.bin")?.length, 256 * 40);
});

test("things that are not zips are refused in plain words", async () => {
  await assert.rejects(() => readZip(new TextEncoder().encode("just some text, definitely not a zip file")), ZipError);
  const good = await bytesOf(createZip([{ path: "a.txt", data: "hello" }]));
  const cut = good.slice(0, good.length - 30);
  await assert.rejects(() => readZip(cut), ZipError);
});

test("a full backup round trip: notes, folders, pictures, tags and settings come back", async () => {
  const { png, id } = await pngWithId();
  const nodes = [
    node("f1", "folder", "Drafts", null, "", { pinned: true, order: 2 }),
    node("n1", "doc", "Rain", "f1", `<!--neonotes:{"tags":["a"]}-->${figure(id)}<p>Hi</p>`, { favorite: true }),
    node("n2", "doc", "Wind", null, "<p>Plain</p>"),
  ];
  const made = await createBackup({ nodes: nodes as never, fetchImage: async () => ({ bytes: png }) });
  const parsed = await parseBackup(await readZip(await bytesOf(made.blob)));
  assert.equal(parsed.nodes.length, 3);
  assert.equal(parsed.images.length, 1);
  assert.equal(parsed.skippedImages, 0);
  const rain = parsed.nodes.find((n) => n.oldId === "n1")!;
  assert.equal(rain.content, nodes[1].content);
  assert.equal(rain.favorite, true);
  assert.equal(parsed.nodes.find((n) => n.oldId === "f1")!.pinned, true);
  assert.deepEqual(parsed.images[0].bytes, png);

  let k = 0;
  const plan = planRestore(parsed, () => `new${++k}`, new Date(2026, 11, 12));
  assert.equal(plan.notes, 2);
  assert.equal(plan.folders, 1);
  const top = plan.nodes[0];
  assert.equal(top.name, "Restored 2026-12-12");
  assert.equal(top.parentId, null);
  const byName = (name: string) => plan.nodes.find((n) => n.name === name)!;
  assert.equal(byName("Drafts").parentId, top.id);
  assert.equal(byName("Rain").parentId, byName("Drafts").id);
  assert.equal(byName("Wind").parentId, top.id);
  assert.equal(byName("Drafts").order, 2);
  assert.equal(byName("Rain").createdAt, 10);
  assert.equal(new Set(plan.nodes.map((n) => n.id)).size, 4);
});

test("a missing or altered picture is skipped, not trusted", async () => {
  const { png, id } = await pngWithId();
  const other = Uint8Array.from([...png.slice(0, 14), 99]); // same signature, different bytes: the id will not match
  const json = JSON.stringify({
    app: "NeoNotes", format: 1, nodes: [node("n", "doc", "N", null)],
    images: [{ id, file: "Images/a.png" }, { id, file: "Images/b.png" }, { id: "z".repeat(32), file: "Images/c.png" }],
    missingImages: ["f".repeat(32)],
  });
  const files = new Map<string, Uint8Array>([
    ["B/neonotes-backup.json", new TextEncoder().encode(json)],
    ["B/Images/a.png", png],
    ["B/Images/b.png", other],
    ["B/Images/c.png", png],
  ]);
  const parsed = await parseBackup(files);
  assert.equal(parsed.images.length, 1);
  assert.equal(parsed.skippedImages, 3); // altered, wrong id, and the one the backup said was missing
});

test("zips that are not NeoNotes backups are refused", async () => {
  const j = (o: unknown) => new Map([["neonotes-backup.json", new TextEncoder().encode(JSON.stringify(o))]]);
  await assert.rejects(() => parseBackup(new Map()), BackupError);
  await assert.rejects(() => parseBackup(j({ app: "Other", format: 1, nodes: [] })), /isn’t a NeoNotes backup/);
  await assert.rejects(() => parseBackup(j({ app: "NeoNotes", format: 2, nodes: [] })), /different version/);
  await assert.rejects(() => parseBackup(j({ app: "NeoNotes", format: 1 })), /damaged/);
  await assert.rejects(() => parseBackup(new Map([["neonotes-backup.json", new TextEncoder().encode("{oops")]])), /damaged/);
});

test("odd entries are cleaned: duplicates and unknown kinds dropped, text trimmed, folders hold no content", async () => {
  const parsed = await parseBackup(new Map([["neonotes-backup.json", new TextEncoder().encode(JSON.stringify({
    app: "NeoNotes", format: 1,
    nodes: [
      node("a", "doc", "x".repeat(1000), null, "<p>ok</p>"),
      node("a", "doc", "dupe", null),
      node("b", "weird", "bad", null),
      { id: "c", kind: "folder", name: "", parentId: 5, content: "<p>no</p>", createdAt: "yesterday" },
      null, 7,
    ],
  }))]]), 555);
  assert.deepEqual(parsed.nodes.map((n) => n.oldId), ["a", "c"]);
  assert.equal(parsed.nodes[0].name.length, 300);
  assert.equal(parsed.nodes[1].name, "New folder");
  assert.equal(parsed.nodes[1].content, "");
  assert.equal(parsed.nodes[1].parentOldId, null);
  assert.equal(parsed.nodes[1].createdAt, 555);
});

test("folders in a loop, and notes whose folder is gone, end up in the restored folder", async () => {
  const parsed = await parseBackup(new Map([["neonotes-backup.json", new TextEncoder().encode(JSON.stringify({
    app: "NeoNotes", format: 1,
    nodes: [node("a", "folder", "A", "b"), node("b", "folder", "B", "a"), node("n", "doc", "Lost", "gone"), node("m", "doc", "Self", "m")],
  }))]]));
  let k = 0;
  const plan = planRestore(parsed, () => `i${++k}`);
  const top = plan.nodes[0].id;
  for (const n of plan.nodes.slice(1)) assert.equal(n.parentId, top, n.name);
});

test("links between restored notes point at the restored copies, using the first-created id when there is one", async () => {
  const link = (id: string) => `<span class="note-link" data-note-link="${id}">x</span>`;
  const parsed = await parseBackup(new Map([["neonotes-backup.json", new TextEncoder().encode(JSON.stringify({
    app: "NeoNotes", format: 1,
    nodes: [
      node("n1", "doc", "One", null, `<p>${link("orig2")}${link("n1")}${link("elsewhere")}</p>`),
      { ...node("n2", "doc", "Two", null), linkId: "orig2" },
    ],
  }))]]));
  let k = 0;
  const plan = planRestore(parsed, () => `id${++k}`);
  const one = plan.nodes.find((n) => n.name === "One")!;
  const two = plan.nodes.find((n) => n.name === "Two")!;
  assert.ok(one.content.includes(`data-note-link="${two.id}"`));
  assert.ok(one.content.includes(`data-note-link="${one.id}"`));
  assert.ok(one.content.includes('data-note-link="elsewhere"'));
  assert.equal(remapLinks("<p>none</p>", new Map()), "<p>none</p>");
});
