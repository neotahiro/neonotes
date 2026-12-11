import { IMAGE_ALIGNS, IMAGE_ID_RE, IMAGE_SIZES, type ImageAlign, type ImageSize } from "./codec";

/** Everything a note remembers about one picture in it. */
export interface ImageAttrs {
  id: string | null;
  width: number;
  height: number;
  size: ImageSize;
  align: ImageAlign;
  alt: string;
  caption: string;
  /** A tiny blurry preview as a data address, shown while the picture loads. */
  blur: string;
}

export const DEFAULT_IMAGE_SIZE: ImageSize = "m";
export const DEFAULT_IMAGE_ALIGN: ImageAlign = "center";
export const MAX_ALT = 500;
export const MAX_CAPTION = 300;

/** Used when a note doesn't say how big a picture is: a normal photo shape, so the page doesn't jump around. */
const FALLBACK = { width: 1200, height: 800 };

export const cleanId = (v: unknown): string | null => (typeof v === "string" && IMAGE_ID_RE.test(v) ? v : null);
export const cleanSize = (v: unknown): ImageSize => (IMAGE_SIZES as unknown[]).includes(v) ? (v as ImageSize) : DEFAULT_IMAGE_SIZE;
export const cleanAlign = (v: unknown): ImageAlign => (IMAGE_ALIGNS as unknown[]).includes(v) ? (v as ImageAlign) : DEFAULT_IMAGE_ALIGN;

export function cleanDimension(v: unknown, fallback: number): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 20000 ? n : fallback;
}

/** Only a small JPEG, PNG or WebP data address is accepted for the blurry preview. Anything else is dropped. */
export function cleanBlur(v: unknown): string {
  return typeof v === "string" && v.length <= 1800 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$/.test(v) ? v : "";
}

export const cleanText = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Reads a picture's details from saved note HTML, treating every value as untrusted. Null if it isn't a usable picture. */
export function readImageAttrs(figure: Element): ImageAttrs | null {
  const id = cleanId(figure.getAttribute("data-note-image"));
  if (!id) return null;
  return {
    id,
    width: cleanDimension(figure.getAttribute("data-w"), FALLBACK.width),
    height: cleanDimension(figure.getAttribute("data-h"), FALLBACK.height),
    size: cleanSize(figure.getAttribute("data-size")),
    align: cleanAlign(figure.getAttribute("data-align")),
    alt: cleanText(figure.querySelector("img")?.getAttribute("alt"), MAX_ALT),
    caption: cleanText(figure.querySelector("figcaption")?.textContent, MAX_CAPTION),
    blur: cleanBlur(figure.getAttribute("data-blur")),
  };
}
