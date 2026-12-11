import type { ImageMime } from "./codec";

/** A picture kept on this device. `uploaded` stays 0 until it has been saved to Google Drive. */
export interface StoredImage {
  id: string;
  blob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
  uploaded: 0 | 1;
  /** Drive refused it (for example, it was too big), so it is not tried again. */
  rejected?: boolean;
  createdAt: number;
}

export interface ImageDb {
  put(image: StoredImage): Promise<void>;
  get(id: string): Promise<StoredImage | undefined>;
  /** Pictures still waiting to be uploaded. */
  pending(): Promise<StoredImage[]>;
  update(id: string, patch: Partial<Pick<StoredImage, "uploaded" | "rejected">>): Promise<void>;
}

/** Keeps pictures in memory only. Used when the browser has no IndexedDB, and in tests. */
export function memoryImageDb(): ImageDb & { all(): StoredImage[] } {
  const map = new Map<string, StoredImage>();
  return {
    all: () => [...map.values()],
    put: async (image) => { map.set(image.id, image); },
    get: async (id) => map.get(id),
    pending: async () => [...map.values()].filter((i) => i.uploaded === 0 && !i.rejected).sort((a, b) => a.createdAt - b.createdAt),
    update: async (id, patch) => {
      const found = map.get(id);
      if (found) map.set(id, { ...found, ...patch });
    },
  };
}

// A separate database from the notes, so nothing about the notes' storage changes.
const DB_NAME = "noenotes-images";
const STORE = "images";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("uploaded", "uploaded");
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

const getDb = () => (dbPromise ??= openDb().catch((err) => { dbPromise = null; throw err; }));

const wrap = <T,>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Pictures kept in the browser's IndexedDB. */
export function indexedImageDb(): ImageDb {
  const store = async (mode: IDBTransactionMode) => (await getDb()).transaction(STORE, mode).objectStore(STORE);
  return {
    put: async (image) => { await wrap((await store("readwrite")).put(image)); },
    get: async (id) => (await wrap((await store("readonly")).get(id))) as StoredImage | undefined,
    pending: async () => {
      const found = (await wrap((await store("readonly")).index("uploaded").getAll(0))) as StoredImage[];
      return found.filter((i) => !i.rejected).sort((a, b) => a.createdAt - b.createdAt);
    },
    update: async (id, patch) => {
      const s = await store("readwrite");
      const found = (await wrap(s.get(id))) as StoredImage | undefined;
      if (found) await wrap(s.put({ ...found, ...patch }));
    },
  };
}
