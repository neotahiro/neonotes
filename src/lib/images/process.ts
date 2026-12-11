import {
  MAX_EDGE, MAX_GIF_BYTES, MAX_IMAGE_BYTES, MAX_SOURCE_BYTES, fitWithin, idFromDigest, sniffImage, type ImageMime,
} from "./codec";

/** A picture ready to keep and upload. */
export interface ProcessedImage {
  id: string;
  blob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
  /** A tiny blurry preview (a data address) shown while the real picture loads. */
  blur: string;
}

/** The picture can't be used. The message is written for the person, so it can be shown as it is. */
export class ImageProblem extends Error {}

/** The browser-specific steps, kept apart so the rest can be tested without a browser. */
export interface ImageDeps {
  /** Opens a picture (with its rotation applied). `source` is handed back to the other steps. */
  decode(blob: Blob): Promise<{ width: number; height: number; source: unknown }>;
  /** Redraws the picture at a new size and saves it as WebP or JPEG. Null if the browser can't. */
  encode(source: unknown, width: number, height: number, type: "image/webp" | "image/jpeg", quality: number): Promise<Blob | null>;
  /** A tiny blurry version as a data address. */
  thumbnail(source: unknown, width: number, height: number): Promise<string>;
  digest(bytes: ArrayBuffer): Promise<ArrayBuffer>;
  release?(source: unknown): void;
}

const GIF_TOO_BIG = `That GIF is bigger than ${MAX_GIF_BYTES / 1_000_000} MB. Animated GIFs are kept as they are, so they can't be made smaller here.`;

/**
 * Gets a picture ready. Photos are redrawn at a sensible size and saved as WebP, which also removes hidden data such as
 * the place a phone photo was taken. Animated GIFs are kept exactly as they are, within a size limit.
 */
export async function processImage(file: File, deps: ImageDeps = browserDeps): Promise<ProcessedImage> {
  const name = file.name || "That file";
  if (file.size > MAX_SOURCE_BYTES) throw new ImageProblem(`${name} is too big (over ${MAX_SOURCE_BYTES / 1_000_000} MB).`);

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const kind = sniffImage(head);
  if (!kind) throw new ImageProblem(`${name} isn't a picture NeoNotes can use. Please use a JPG, PNG, WebP or GIF.`);
  if (kind === "image/gif" && file.size > MAX_GIF_BYTES) throw new ImageProblem(GIF_TOO_BIG);

  let decoded: Awaited<ReturnType<ImageDeps["decode"]>>;
  try {
    decoded = await deps.decode(file);
  } catch {
    throw new ImageProblem(`Couldn't open ${name}. The file may be damaged.`);
  }

  try {
    const { width: srcW, height: srcH, source } = decoded;
    let blob: Blob;
    let mime: ImageMime;
    let width = srcW;
    let height = srcH;

    if (kind === "image/gif") {
      blob = file.type === "image/gif" ? file : new Blob([await file.arrayBuffer()], { type: "image/gif" });
      mime = "image/gif";
    } else {
      // Try a normal quality at the full allowed size, then smaller if the result is still too heavy.
      const first = kind === "image/png" ? 0.9 : 0.82;
      const attempts: [number, number][] = [[MAX_EDGE, first], [MAX_EDGE, 0.7], [1400, 0.7], [1000, 0.6]];
      let result: { blob: Blob; mime: ImageMime; width: number; height: number } | null = null;
      for (const [edge, quality] of attempts) {
        const size = fitWithin(srcW, srcH, edge);
        let out = await deps.encode(source, size.width, size.height, "image/webp", quality);
        let type: ImageMime = "image/webp";
        if (!out || out.type !== "image/webp") {
          out = await deps.encode(source, size.width, size.height, "image/jpeg", Math.min(quality + 0.03, 0.9));
          type = "image/jpeg";
        }
        if (!out) throw new ImageProblem(`Couldn't prepare ${name}.`);
        if (out.size <= MAX_IMAGE_BYTES) {
          result = { blob: out, mime: type, ...size };
          break;
        }
      }
      if (!result) throw new ImageProblem(`${name} is too detailed to shrink enough. Try a smaller picture.`);
      ({ blob, mime, width, height } = result);
    }

    const id = idFromDigest(await deps.digest(await blob.arrayBuffer()));
    const small = fitWithin(width, height, 24);
    let blur = "";
    try {
      blur = await deps.thumbnail(source, small.width, small.height);
    } catch {
      /* the preview is a nicety; the picture works without it */
    }
    if (blur.length > 1800) blur = "";
    return { id, blob, mime, width, height, blur };
  } finally {
    deps.release?.(decoded.source);
  }
}

// ---- the real browser steps ------------------------------------------------------------------------------------

function drawTo(source: ImageBitmap, width: number, height: number, flatten: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  if (flatten) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export const browserDeps: ImageDeps = {
  async decode(blob) {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { width: bitmap.width, height: bitmap.height, source: bitmap };
  },
  async encode(source, width, height, type, quality) {
    return toBlob(drawTo(source as ImageBitmap, width, height, type === "image/jpeg"), type, quality);
  },
  async thumbnail(source, width, height) {
    return drawTo(source as ImageBitmap, width, height, true).toDataURL("image/jpeg", 0.5);
  },
  digest: (bytes) => crypto.subtle.digest("SHA-256", bytes),
  release(source) {
    (source as ImageBitmap).close?.();
  },
};
