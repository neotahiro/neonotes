import type { ImageMime } from "./codec";
import { imageUrl } from "./codec";
import { indexedImageDb, memoryImageDb, type ImageDb, type StoredImage } from "./localStore";
import { ImageProblem, processImage, type ProcessedImage } from "./process";

/** How an upload attempt went. */
export type UploadResult = "ok" | "offline" | "reauth" | "retry" | "rejected";

/** A picture that was just added, with what the note needs to remember about it. */
export interface AddedImage {
  id: string;
  width: number;
  height: number;
  blur: string;
  name: string;
}

export interface ServiceParts {
  db: ImageDb;
  process: (file: File) => Promise<ProcessedImage>;
  upload: (image: StoredImage) => Promise<UploadResult>;
  objectUrl: (blob: Blob) => string;
  now?: () => number;
}

/**
 * Pictures on this device: it prepares them, keeps them until they are safely in Google Drive, and uploads them
 * in the background, trying again whenever the connection or sign-in comes back.
 */
export function createImageService(parts: ServiceParts) {
  const { db, process, upload, objectUrl } = parts;
  const now = parts.now ?? Date.now;
  const urls = new Map<string, string>();
  const listeners = new Set<(pending: number) => void>();
  let pending = 0;
  let run: Promise<void> | null = null;
  let again = false;

  const setPending = (n: number) => {
    if (n === pending) return;
    pending = n;
    listeners.forEach((fn) => fn(n));
  };
  const refresh = async () => setPending((await db.pending()).length);

  /**
   * Uploads everything waiting, one at a time, and stops at the first sign that there is no connection or sign-in.
   * If an upload is already running, this waits for it (and makes it check again for anything new).
   */
  function uploadPending(): Promise<void> {
    if (run) {
      again = true;
      return run;
    }
    run = (async () => {
      try {
        do {
          again = false;
          const waiting = await db.pending();
          setPending(waiting.length);
          for (const image of waiting) {
            const result = await upload(image);
            if (result === "ok") await db.update(image.id, { uploaded: 1 });
            else if (result === "rejected") await db.update(image.id, { rejected: true });
            else break; // offline, signed out, or a server hiccup: try again later
            setPending((await db.pending()).length);
          }
        } while (again);
      } finally {
        run = null;
        await refresh().catch(() => undefined);
      }
    })();
    return run;
  }

  return {
    /** Prepares and keeps the pictures. One that can't be used doesn't stop the others. */
    async addFiles(files: File[]): Promise<{ images: AddedImage[]; problems: string[] }> {
      const images: AddedImage[] = [];
      const problems: string[] = [];
      for (const file of files) {
        try {
          const done = await process(file);
          const existing = await db.get(done.id);
          if (!existing) {
            await db.put({ id: done.id, blob: done.blob, mime: done.mime, width: done.width, height: done.height, uploaded: 0, createdAt: now() });
          }
          images.push({ id: done.id, width: done.width, height: done.height, blur: done.blur, name: file.name });
        } catch (err) {
          problems.push(err instanceof ImageProblem ? err.message : `Couldn't add ${file.name || "that file"}.`);
        }
      }
      if (images.length) {
        await refresh().catch(() => undefined);
        void uploadPending();
      }
      return { images, problems };
    },

    /** An address for showing a picture that is stored on this device, or null if it isn't here. */
    async localUrl(id: string): Promise<string | null> {
      const known = urls.get(id);
      if (known) return known;
      const stored = await db.get(id).catch(() => undefined);
      if (!stored) return null;
      const url = objectUrl(stored.blob);
      urls.set(id, url);
      return url;
    },

    /** A picture stored on this device, as a file (for backups), or null if it isn't here. */
    async localFile(id: string): Promise<{ blob: Blob; mime: ImageMime } | null> {
      const stored = await db.get(id).catch(() => undefined);
      return stored ? { blob: stored.blob, mime: stored.mime } : null;
    },

    /** Keeps a picture from a backup under its original id, and sends it to Drive in the background. */
    async restoreFile(id: string, blob: Blob, mime: ImageMime, width: number, height: number): Promise<void> {
      if (!(await db.get(id))) await db.put({ id, blob, mime, width, height, uploaded: 0, createdAt: now() });
      await refresh().catch(() => undefined);
      void uploadPending();
    },

    uploadPending,
    refresh,
    pendingCount: () => pending,
    subscribe(fn: (pending: number) => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}

export type ImageService = ReturnType<typeof createImageService>;

/** Sends one picture to the server. */
export async function uploadToServer(image: StoredImage): Promise<UploadResult> {
  try {
    const res = await fetch("/api/drive/image", {
      method: "POST",
      headers: {
        "Content-Type": image.mime satisfies ImageMime,
        "X-Image-Id": image.id,
        "X-Image-Width": String(image.width),
        "X-Image-Height": String(image.height),
      },
      body: image.blob,
    });
    if (res.ok) return "ok";
    if (res.status === 401) return "reauth";
    if (res.status === 400 || res.status === 413) return "rejected";
    return "retry";
  } catch {
    return "offline";
  }
}

let current: ImageService | null = null;

/** The one service the app uses. Created on first use, in the browser. */
export function getImageService(): ImageService {
  if (!current) {
    let db: ImageDb;
    try {
      db = typeof indexedDB === "undefined" ? memoryImageDb() : indexedImageDb();
    } catch {
      db = memoryImageDb();
    }
    current = createImageService({ db, process: (file) => processImage(file), upload: uploadToServer, objectUrl: (blob) => URL.createObjectURL(blob) });
  }
  return current;
}

/** Swaps the service (used by tests). */
export function setImageServiceForTests(service: ImageService | null) {
  current = service;
}

export { imageUrl };
