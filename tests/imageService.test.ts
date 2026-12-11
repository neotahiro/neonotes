import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryImageDb } from "../src/lib/images/localStore";
import { ImageProblem, type ProcessedImage } from "../src/lib/images/process";
import { createImageService, type UploadResult } from "../src/lib/images/service";

const fakeProcessed = (id: string): ProcessedImage => ({ id, blob: new Blob([id]), mime: "image/webp", width: 800, height: 600, blur: "data:image/jpeg;base64,AAAA" });
const named = (name: string) => new File(["x"], name, { type: "image/jpeg" });

function setup(results: UploadResult[] | (() => UploadResult) = ["ok"]) {
  const db = memoryImageDb();
  const uploads: string[] = [];
  let i = 0;
  const service = createImageService({
    db,
    process: async (file) => {
      if (file.name.startsWith("bad")) throw new ImageProblem(`${file.name} isn't a picture`);
      if (file.name.startsWith("crash")) throw new Error("boom");
      return fakeProcessed(`id-${file.name}`);
    },
    upload: async (image) => {
      uploads.push(image.id);
      return typeof results === "function" ? results() : (results[Math.min(i++, results.length - 1)] as UploadResult);
    },
    objectUrl: (blob) => `blob:fake/${blob.size}`,
  });
  return { db, service, uploads };
}
const settle = () => new Promise((r) => setTimeout(r, 15));

test("added pictures are kept and then uploaded in the background", async () => {
  const { service, db, uploads } = setup();
  const out = await service.addFiles([named("a.jpg"), named("b.jpg")]);
  assert.deepEqual(out.images.map((i) => i.id), ["id-a.jpg", "id-b.jpg"]);
  assert.equal(out.images[0].blur.startsWith("data:image/jpeg"), true);
  assert.deepEqual(out.problems, []);
  await settle();
  assert.deepEqual(uploads, ["id-a.jpg", "id-b.jpg"]);
  assert.equal((await db.pending()).length, 0);
  assert.equal(service.pendingCount(), 0);
});

test("a picture that can't be used doesn't stop the others, and the person is told why", async () => {
  const { service } = setup();
  const out = await service.addFiles([named("bad.txt"), named("good.jpg"), named("crash.jpg")]);
  assert.deepEqual(out.images.map((i) => i.id), ["id-good.jpg"]);
  assert.equal(out.problems.length, 2);
  assert.match(out.problems[0], /bad\.txt isn't a picture/);
  assert.match(out.problems[1], /Couldn't add crash\.jpg/);
});

test("with no connection, pictures wait and are uploaded once it returns", async () => {
  let online = false;
  const { service, db, uploads } = setup(() => (online ? "ok" : "offline"));
  const seen: number[] = [];
  service.subscribe((n) => seen.push(n));
  await service.addFiles([named("a.jpg"), named("b.jpg")]);
  await settle();
  assert.equal((await db.pending()).length, 2);
  assert.equal(service.pendingCount(), 2);
  assert.deepEqual(uploads, ["id-a.jpg"], "stops at the first failure instead of hammering");
  online = true;
  await service.uploadPending();
  assert.equal(service.pendingCount(), 0);
  assert.deepEqual(seen.at(-1), 0);
  assert.ok(seen.includes(2));
});

test("being signed out also pauses uploads without losing anything", async () => {
  const { service, db } = setup(["reauth"]);
  await service.addFiles([named("a.jpg")]);
  await settle();
  assert.equal((await db.pending()).length, 1);
});

test("a picture the server refuses is not tried again", async () => {
  const { service, db, uploads } = setup(["rejected", "ok"]);
  await service.addFiles([named("a.jpg"), named("b.jpg")]);
  await settle();
  await service.uploadPending();
  assert.deepEqual(uploads, ["id-a.jpg", "id-b.jpg"]);
  assert.equal((await db.pending()).length, 0);
  assert.equal(db.all().find((i) => i.id === "id-a.jpg")!.rejected, true);
});

test("adding the same picture again doesn't undo its upload", async () => {
  const { service, db, uploads } = setup(["ok"]);
  await service.addFiles([named("a.jpg")]);
  await settle();
  await service.addFiles([named("a.jpg")]);
  await settle();
  assert.equal(db.all().length, 1);
  assert.equal(db.all()[0].uploaded, 1);
  assert.deepEqual(uploads, ["id-a.jpg"]);
});

test("overlapping upload runs never send the same picture twice at once", async () => {
  let inFlight = 0;
  let overlap = 0;
  const db = memoryImageDb();
  const service = createImageService({
    db,
    process: async (file) => fakeProcessed(`id-${file.name}`),
    upload: async () => {
      inFlight++;
      overlap = Math.max(overlap, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return "ok";
    },
    objectUrl: () => "blob:x",
  });
  await service.addFiles([named("a.jpg"), named("b.jpg"), named("c.jpg")]);
  await Promise.all([service.uploadPending(), service.uploadPending(), service.uploadPending()]);
  await settle();
  assert.equal(overlap, 1);
  assert.equal(service.pendingCount(), 0);
});

test("a picture stored here can be shown from this device; others can't", async () => {
  const { service } = setup();
  assert.equal(await service.localUrl("id-a.jpg"), null);
  await service.addFiles([named("a.jpg")]);
  const url = await service.localUrl("id-a.jpg");
  assert.match(url!, /^blob:fake/);
  assert.equal(await service.localUrl("id-a.jpg"), url);
});
