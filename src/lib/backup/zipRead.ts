/**
 * Reads a zip file: the ones NeoNotes writes (stored, no compression) and ones that were re-saved by a computer
 * (deflate compression). Zip64 and encrypted zips are refused with a plain message.
 */

export class ZipError extends Error {}

export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ENTRY_BYTES = 60_000_000;
export const MAX_TOTAL_BYTES = 400_000_000;

async function inflate(data: Uint8Array, expected: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ZipError("This browser can’t open compressed zip files. Use the zip straight from NeoNotes’ Download backup.");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const out = new Uint8Array(await new Response(stream).arrayBuffer());
  if (out.length !== expected) throw new ZipError("The zip file is damaged.");
  return out;
}

/** Every file in the zip, by its path. Folders are skipped. */
export async function readZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record is in the last 22 bytes, or a little earlier if the zip has a comment.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new ZipError("That doesn’t look like a zip file.");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new ZipError("This zip is too big or uses a format NeoNotes can’t read.");
  if (count > MAX_ZIP_ENTRIES) throw new ZipError("This zip has too many files to be a NeoNotes backup.");

  const out = new Map<string, Uint8Array>();
  let total = 0;
  const decoder = new TextDecoder("utf-8");
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ZipError("The zip file is damaged.");
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const rawSize = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    if (flags & 1) throw new ZipError("This zip is password protected.");
    if (size === 0xffffffff || rawSize === 0xffffffff) throw new ZipError("This zip is too big or uses a format NeoNotes can’t read.");
    if (rawSize > MAX_ENTRY_BYTES || (total += rawSize) > MAX_TOTAL_BYTES) throw new ZipError("This zip is too big to be a NeoNotes backup.");
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new ZipError("The zip file is damaged.");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + size > bytes.length) throw new ZipError("The zip file is damaged.");
    const data = bytes.subarray(start, start + size);
    if (method === 0) {
      if (size !== rawSize) throw new ZipError("The zip file is damaged.");
      out.set(name, data);
    } else if (method === 8) out.set(name, await inflate(data, rawSize));
    else throw new ZipError("This zip uses a compression NeoNotes can’t read.");
  }
  return out;
}
