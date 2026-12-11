import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, test } from "node:test";
import { BadRequestError, listNodes, listTrashed } from "../src/lib/drive/drive";
import { readImage, storeImage } from "../src/lib/drive/images";
import { IMAGE_ID_RE, MAX_IMAGE_BYTES, extensionFor, fitWithin, idFromDigest, sniffImage } from "../src/lib/images/codec";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3, 4]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 9, 9]);
const GIF = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);
const idOf = (b: Uint8Array) => idFromDigest(createHash("sha256").update(b).digest());

test("the first bytes decide what a picture really is", () => {
  assert.equal(sniffImage(PNG), "image/png");
  assert.equal(sniffImage(JPG), "image/jpeg");
  assert.equal(sniffImage(GIF), "image/gif");
  assert.equal(sniffImage(WEBP), "image/webp");
  assert.equal(sniffImage(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x38, 0x61, 0, 0, 0, 0, 0, 0])), null); // not a real GIF version
});

test("things that are not supported pictures are refused, whatever they claim to be", () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const html = new TextEncoder().encode("<!doctype html><html><body>hi</body></html>");
  const wave = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 10, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 0, 0]);
  for (const bytes of [svg, html, wave, new Uint8Array(0), Uint8Array.from([1, 2, 3])]) assert.equal(sniffImage(bytes), null);
});

test("a picture's id is the same for the same bytes and different for different bytes", () => {
  assert.match(idOf(PNG), IMAGE_ID_RE);
  assert.equal(idOf(PNG), idOf(Uint8Array.from(PNG)));
  assert.notEqual(idOf(PNG), idOf(JPG));
  assert.equal(extensionFor("image/jpeg"), "jpg");
});

test("big pictures are scaled down to fit, small ones are left alone", () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1800, height: 1350 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 1350, height: 1800 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(1800, 1800), { width: 1800, height: 1800 });
  assert.deepEqual(fitWithin(20000, 1), { width: 1800, height: 1 });
});

// ---- the Drive side, with a pretend Drive
type Call = { method: string; url: string; body?: unknown };
const realFetch = globalThis.fetch;
const calls: Call[] = [];
let files: Record<string, { bytes: Uint8Array }> = {};
let existingImageId: string | null = null;
let folderExists = false;

function pretendDrive() {
  calls.length = 0;
  files = {};
  existingImageId = null;
  folderExists = false;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(String(url));
    calls.push({ method: init.method ?? "GET", url: String(url), body: init.body });
    const json = (o: unknown) => new Response(JSON.stringify(o));
    if (u.pathname.endsWith("/files") && (init.method ?? "GET") === "GET") {
      const q = u.searchParams.get("q") ?? "";
      if (q.includes("value='images'")) return json({ files: folderExists ? [{ id: "IMGFOLDER" }] : [] });
      if (q.includes("key='imageId'")) return json({ files: existingImageId && q.includes(`value='${existingImageId}'`) ? [{ id: "FILE1" }] : [] });
      return json({ files: [] });
    }
    if (u.pathname.endsWith("/files") && init.method === "POST" && !u.searchParams.get("uploadType")) return json({ id: "IMGFOLDER" });
    if (u.searchParams.get("uploadType") === "multipart") return json({ id: "NEWFILE" });
    if (u.searchParams.get("alt") === "media") {
      const id = u.pathname.split("/").pop()!;
      return new Response(files[id]?.bytes ?? new Uint8Array(0));
    }
    return json({});
  }) as typeof fetch;
}
afterEach(() => { globalThis.fetch = realFetch; });

test("a new picture is saved as its own file in the Images folder, and the folder is created once", async () => {
  pretendDrive();
  const out = await storeImage("tokA", "ROOT", PNG, idOf(PNG), { width: 800, height: 600 });
  assert.deepEqual(out, { id: idOf(PNG), existed: false });
  const folderCreate = calls.find((c) => c.method === "POST" && !c.url.includes("uploadType"))!;
  assert.match(String(folderCreate.body), /"name":"Images"/);
  assert.match(String(folderCreate.body), /"parents":\["ROOT"\]/);
  const upload = calls.find((c) => c.url.includes("uploadType=multipart"))!;
  const sent = Buffer.from(upload.body as Buffer);
  assert.ok(sent.includes(Buffer.from(PNG)), "the picture's bytes are in the upload");
  const text = sent.toString("latin1");
  assert.match(text, new RegExp(`"name":"${idOf(PNG)}\\.png"`));
  assert.match(text, /"parents":\["IMGFOLDER"\]/);
  assert.match(text, /"noenotes":"image"/);
  assert.match(text, new RegExp(`"imageId":"${idOf(PNG)}"`));
  assert.match(text, /"w":"800"/);

  // A second picture reuses the folder.
  pretendDrive();
  folderExists = true;
  await storeImage("tokA", "ROOT", JPG, null);
  assert.equal(calls.filter((c) => c.method === "POST" && !c.url.includes("uploadType")).length, 0);
});

test("saving the same picture twice keeps one copy", async () => {
  pretendDrive();
  existingImageId = idOf(GIF);
  const out = await storeImage("tokB", "ROOT", GIF, idOf(GIF));
  assert.deepEqual(out, { id: idOf(GIF), existed: true });
  assert.equal(calls.some((c) => c.url.includes("uploadType")), false);
});

test("bad pictures are refused before anything is sent to Drive", async () => {
  pretendDrive();
  await assert.rejects(storeImage("t", "ROOT", new Uint8Array(0), null), BadRequestError);
  await assert.rejects(storeImage("t", "ROOT", new TextEncoder().encode("<svg><script>x</script></svg>"), null), BadRequestError);
  await assert.rejects(storeImage("t", "ROOT", new Uint8Array(MAX_IMAGE_BYTES + 1).fill(1), null), BadRequestError);
  await assert.rejects(storeImage("t", "ROOT", PNG, idOf(JPG)), BadRequestError); // id for different bytes
  const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
  big.set(PNG);
  await assert.rejects(storeImage("t", "ROOT", big, null), BadRequestError);
  assert.equal(calls.length, 0);
});

test("reading a picture gives back its bytes and its real type", async () => {
  pretendDrive();
  existingImageId = idOf(JPG);
  files["FILE1"] = { bytes: JPG };
  const out = await readImage("tok", idOf(JPG));
  assert.equal(out?.mime, "image/jpeg");
  assert.deepEqual(new Uint8Array(out!.bytes), JPG);
  const search = calls.find((c) => c.url.includes("imageId"))!;
  assert.match(decodeURIComponent(search.url), /trashed=false/);
});

test("a missing picture, or a file that is not a picture, reads as nothing", async () => {
  pretendDrive();
  assert.equal(await readImage("tok", "a".repeat(32)), null);
  existingImageId = "b".repeat(32);
  files["FILE1"] = { bytes: new TextEncoder().encode("<html>not a picture at all</html>") };
  assert.equal(await readImage("tok", "b".repeat(32)), null);
});

test("an id can't be used to sneak extra words into the Drive search", async () => {
  pretendDrive();
  for (const bad of ["x' or trashed=true or 'a'='a", "", "A".repeat(32), "a".repeat(31), "a".repeat(33), "../etc"]) {
    assert.equal(await readImage("tok", bad), null);
  }
  assert.equal(calls.length, 0);
});

test("picture files can never turn up in the list of notes or the trash", async () => {
  pretendDrive();
  await listNodes("tok", "ROOT");
  await listTrashed("tok");
  const searches = calls.filter((c) => c.url.includes("/files?")).map((c) => decodeURIComponent(new URL(c.url).searchParams.get("q") ?? ""));
  assert.ok(searches.length >= 2);
  for (const q of searches) {
    assert.match(q, /key='noenotes' and value='node'/);
    assert.doesNotMatch(q, /value='image'/);
  }
});
