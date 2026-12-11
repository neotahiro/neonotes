/**
 * Rules for pictures that work the same in the browser and on the server: what counts as a picture, how big it may
 * be, and how a picture gets its id. No browser or server features are used here, so it is easy to test.
 */

export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];

/** The most a stored picture may weigh. Vercel refuses requests over about 4.5 MB, so this keeps a safe margin. */
export const MAX_IMAGE_BYTES = 4_000_000;
/** Animated GIFs are kept as they are (shrinking would stop the animation), so they get a lower limit. */
export const MAX_GIF_BYTES = 3_000_000;
/** The biggest file we will even try to open. */
export const MAX_SOURCE_BYTES = 30_000_000;
/** Photos are scaled down until their longest side is at most this many pixels. */
export const MAX_EDGE = 1800;

/** A picture's id is the first half of the SHA-256 of its bytes: the same picture always gets the same id. */
export const IMAGE_ID_RE = /^[a-f0-9]{32}$/;

export type ImageSize = "s" | "m" | "l" | "full";
export type ImageAlign = "left" | "center" | "right";
export const IMAGE_SIZES: ImageSize[] = ["s", "m", "l", "full"];
export const IMAGE_ALIGNS: ImageAlign[] = ["left", "center", "right"];

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((b, i) => bytes[offset + i] === b);

/** Looks at the first bytes to tell what a file really is, whatever its name or label claims. Null if it isn't a supported picture. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export function extensionFor(mime: ImageMime): string {
  return { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[mime];
}

/** Scales a size down so the longest side is at most `max`. Never makes anything bigger. */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Turns a SHA-256 result into the picture's id. */
export function idFromDigest(digest: ArrayBuffer | Uint8Array): string {
  const bytes = digest instanceof Uint8Array ? digest : new Uint8Array(digest);
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The address a picture is served from. */
export const imageUrl = (id: string): string => `/api/drive/image?id=${id}`;
