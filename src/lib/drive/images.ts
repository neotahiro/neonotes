/**
 * Server-only: pictures in Google Drive. Each picture is its own file in an "Images" folder inside the app's folder.
 * The file is found again by its id (a fingerprint of its bytes), kept in the file's app properties.
 */
import { createHash } from "node:crypto";
import { IMAGE_ID_RE, MAX_IMAGE_BYTES, extensionFor, idFromDigest, sniffImage, type ImageMime } from "@/lib/images/codec";
import { API, BadRequestError, FOLDER_MIME, UPLOAD, driveRequest, send } from "./drive";

const imagesFolderCache = new Map<string, string>();

/** Finds the "Images" folder, creating it on first use. */
export async function ensureImagesFolder(token: string, rootId: string): Promise<string> {
  const key = `${token}:${rootId}`;
  const cached = imagesFolderCache.get(key);
  if (cached) return cached;

  const q = `mimeType='${FOLDER_MIME}' and trashed=false and '${rootId}' in parents and appProperties has { key='noenotes' and value='images' }`;
  const params = new URLSearchParams({ q, fields: "files(id)", orderBy: "createdTime", pageSize: "1", spaces: "drive" });
  const found = await driveRequest<{ files: { id: string }[] }>(token, `/files?${params}`);
  let id = found.files[0]?.id;
  if (!id) {
    const created = await driveRequest<{ id: string }>(token, "/files?fields=id", {
      method: "POST",
      body: JSON.stringify({ name: "Images", mimeType: FOLDER_MIME, parents: [rootId], appProperties: { noenotes: "images" } }),
    });
    id = created.id;
  }
  imagesFolderCache.set(key, id);
  return id;
}

/** The Drive file holding a picture, or null. The id is checked first, so it can't smuggle anything into the search. */
async function findImageFile(token: string, id: string): Promise<string | null> {
  if (!IMAGE_ID_RE.test(id)) return null;
  const q = `trashed=false and appProperties has { key='noenotes' and value='image' } and appProperties has { key='imageId' and value='${id}' }`;
  const params = new URLSearchParams({ q, fields: "files(id)", pageSize: "1", spaces: "drive" });
  const found = await driveRequest<{ files: { id: string }[] }>(token, `/files?${params}`);
  return found.files[0]?.id ?? null;
}

function multipartBinary(metadata: object, mime: string, bytes: Uint8Array) {
  const boundary = `noenotes${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const head = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--`);
  return { body: Buffer.concat([head, Buffer.from(bytes), tail]), contentType: `multipart/related; boundary=${boundary}` };
}

/**
 * Saves a picture. The server works out the picture's id itself from the bytes, and the browser's claimed id must agree,
 * so an id always means exactly one picture. Saving the same picture twice keeps one copy.
 */
export async function storeImage(
  token: string,
  rootId: string,
  bytes: Uint8Array,
  claimedId: string | null,
  size?: { width: number; height: number },
): Promise<{ id: string; existed: boolean }> {
  if (bytes.length === 0) throw new BadRequestError("Empty file");
  if (bytes.length > MAX_IMAGE_BYTES) throw new BadRequestError("That picture is too big");
  const mime = sniffImage(bytes);
  if (!mime) throw new BadRequestError("That isn't a supported picture");
  const id = idFromDigest(createHash("sha256").update(bytes).digest());
  if (claimedId !== null && claimedId !== id) throw new BadRequestError("The picture doesn't match its id");

  if (await findImageFile(token, id)) return { id, existed: true };

  const folder = await ensureImagesFolder(token, rootId);
  const appProperties: Record<string, string> = { noenotes: "image", imageId: id };
  if (size) {
    appProperties.w = String(size.width);
    appProperties.h = String(size.height);
  }
  const mp = multipartBinary({ name: `${id}.${extensionFor(mime)}`, mimeType: mime, parents: [folder], appProperties }, mime, bytes);
  await send(token, `${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: "POST",
    body: mp.body as unknown as BodyInit,
    headers: { "Content-Type": mp.contentType },
  });
  return { id, existed: false };
}

/** A stored picture's bytes and its real type (worked out from the bytes, not from what Drive says). Null if there is none. */
export async function readImage(token: string, id: string): Promise<{ bytes: ArrayBuffer; mime: ImageMime } | null> {
  const fileId = await findImageFile(token, id);
  if (!fileId) return null;
  const res = await send(token, `${API}/files/${fileId}?alt=media`);
  const bytes = await res.arrayBuffer();
  const mime = sniffImage(new Uint8Array(bytes));
  return mime ? { bytes, mime } : null;
}
