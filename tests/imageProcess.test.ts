import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { MAX_GIF_BYTES, MAX_IMAGE_BYTES, idFromDigest } from "../src/lib/images/codec";
import { ImageProblem, processImage, type ImageDeps } from "../src/lib/images/process";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const JPG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];
const file = (head: number[], name: string, type: string, extra = 0) => new File([Uint8Array.from([...head, ...new Array(extra).fill(7)])], name, { type });
const sha = async (blob: Blob) => idFromDigest(createHash("sha256").update(Buffer.from(await blob.arrayBuffer())).digest());

interface Fake extends ImageDeps {
  encodes: { w: number; h: number; type: string; q: number }[];
  released: number;
}
/** A pretend browser. `sizes` says how heavy each successive encoded result is. */
function fake(opts: { width?: number; height?: number; sizes?: number[]; webp?: boolean; decodeFails?: boolean; blur?: string | Error } = {}): Fake {
  const sizes = [...(opts.sizes ?? [50_000])];
  const f: Fake = {
    encodes: [],
    released: 0,
    async decode() {
      if (opts.decodeFails) throw new Error("bad");
      return { width: opts.width ?? 4000, height: opts.height ?? 3000, source: "SRC" };
    },
    async encode(_s, w, h, type, q) {
      f.encodes.push({ w, h, type, q });
      const size = sizes.length > 1 ? sizes.shift()! : sizes[0];
      const actual = type === "image/webp" && opts.webp === false ? "image/png" : type; // a browser that can't save WebP hands back PNG
      return new Blob([new Uint8Array(size).fill(type === "image/jpeg" ? 2 : 1)], { type: actual });
    },
    async thumbnail() {
      if (opts.blur instanceof Error) throw opts.blur;
      return opts.blur ?? "data:image/jpeg;base64,/9j/4AAQ";
    },
    digest: (bytes) => crypto.subtle.digest("SHA-256", bytes),
    release() { f.released++; },
  };
  return f;
}

test("a big photo is scaled down and saved as WebP, with an id made from its final bytes", async () => {
  const deps = fake();
  const out = await processImage(file(JPG, "holiday.jpg", "image/jpeg"), deps);
  assert.deepEqual([out.width, out.height, out.mime], [1800, 1350, "image/webp"]);
  assert.deepEqual(deps.encodes, [{ w: 1800, h: 1350, type: "image/webp", q: 0.82 }]);
  assert.equal(out.id, await sha(out.blob));
  assert.match(out.blur, /^data:image\/jpeg;base64,/);
  assert.equal(deps.released, 1);
});

test("a screenshot (PNG) is saved at a higher quality", async () => {
  const deps = fake({ width: 1200, height: 800 });
  await processImage(file(PNG, "shot.png", "image/png"), deps);
  assert.equal(deps.encodes[0].q, 0.9);
});

test("a small picture is never made bigger", async () => {
  const out = await processImage(file(JPG, "icon.jpg", "image/jpeg"), fake({ width: 300, height: 200 }));
  assert.deepEqual([out.width, out.height], [300, 200]);
});

test("a browser that can't save WebP gets a JPEG instead", async () => {
  const deps = fake({ webp: false });
  const out = await processImage(file(JPG, "a.jpg", "image/jpeg"), deps);
  assert.equal(out.mime, "image/jpeg");
  assert.deepEqual(deps.encodes.map((e) => e.type), ["image/webp", "image/jpeg"]);
});

test("if the result is still too heavy, it tries smaller until it fits", async () => {
  const deps = fake({ sizes: [MAX_IMAGE_BYTES + 1, MAX_IMAGE_BYTES + 1, 900_000] });
  const out = await processImage(file(JPG, "a.jpg", "image/jpeg"), deps);
  assert.deepEqual(deps.encodes.map((e) => Math.max(e.w, e.h)), [1800, 1800, 1400]);
  assert.equal(Math.max(out.width, out.height), 1400);
});

test("a picture that can't be made small enough is refused with a clear message", async () => {
  await assert.rejects(processImage(file(JPG, "huge.jpg", "image/jpeg"), fake({ sizes: [MAX_IMAGE_BYTES * 2] })), (e) => e instanceof ImageProblem && /huge\.jpg/.test(e.message));
});

test("an animated GIF is kept exactly as it is", async () => {
  const deps = fake({ width: 480, height: 270 });
  const gif = file(GIF, "loop.gif", "image/gif", 2000);
  const out = await processImage(gif, deps);
  assert.equal(out.mime, "image/gif");
  assert.deepEqual([out.width, out.height], [480, 270]);
  assert.equal(deps.encodes.length, 0);
  assert.equal(out.id, await sha(gif));
});

test("a GIF over the size limit is refused", async () => {
  await assert.rejects(processImage(file(GIF, "big.gif", "image/gif", MAX_GIF_BYTES), fake()), (e) => e instanceof ImageProblem && /GIF/.test(e.message));
});

test("files that aren't supported pictures are refused, even if they are named like one", async () => {
  const text = new File(["just some words, not a picture"], "photo.jpg", { type: "image/jpeg" });
  await assert.rejects(processImage(text, fake()), (e) => e instanceof ImageProblem && /photo\.jpg/.test(e.message) && /JPG, PNG, WebP or GIF/.test(e.message));
  const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], "logo.svg", { type: "image/svg+xml" });
  await assert.rejects(processImage(svg, fake()), ImageProblem);
});

test("a damaged picture gives a friendly message", async () => {
  await assert.rejects(processImage(file(JPG, "broken.jpg", "image/jpeg"), fake({ decodeFails: true })), (e) => e instanceof ImageProblem && /broken\.jpg/.test(e.message));
});

test("the blurry preview is optional: it may fail or be too long and the picture still works", async () => {
  const failing = await processImage(file(JPG, "a.jpg", "image/jpeg"), fake({ blur: new Error("no canvas") }));
  assert.equal(failing.blur, "");
  const long = await processImage(file(JPG, "a.jpg", "image/jpeg"), fake({ blur: "data:image/jpeg;base64," + "A".repeat(3000) }));
  assert.equal(long.blur, "");
});
