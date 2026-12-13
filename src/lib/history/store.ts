import { bodyOf, isEmptyNote, LIMITS, pruneIds, wordCount, type Reason, type Snapshot } from "./history";

/**
 * Versions of each note, kept on this device (in the browser's IndexedDB, a separate database from the notes).
 * They are not sent to Google Drive: every device keeps its own history.
 */

export interface HistoryDb {
  add(s: Snapshot): Promise<void>;
  /** Every version of one note, in any order. */
  list(noteId: string): Promise<Snapshot[]>;
  remove(ids: string[]): Promise<void>;
  patch(id: string, patch: Partial<Pick<Snapshot, "name" | "keep">>): Promise<void>;
}

export function memoryHistoryDb(): HistoryDb {
  const map = new Map<string, Snapshot>();
  return {
    add: async (s) => { map.set(s.id, s); },
    list: async (noteId) => [...map.values()].filter((s) => s.noteId === noteId),
    remove: async (ids) => { for (const id of ids) map.delete(id); },
    patch: async (id, p) => { const f = map.get(id); if (f) map.set(id, { ...f, ...p }); },
  };
}

const DB_NAME = "noenotes-history";
const STORE = "snaps";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB is not available")); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("noteId", "noteId"); };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}
const getDb = () => (dbPromise ??= openDb().catch((err) => { dbPromise = null; throw err; }));
const wrap = <T,>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });

export function indexedHistoryDb(): HistoryDb {
  return {
    add: async (s) => { const tx = (await getDb()).transaction(STORE, "readwrite"); tx.objectStore(STORE).put(s); await done(tx); },
    list: async (noteId) => (await wrap((await getDb()).transaction(STORE, "readonly").objectStore(STORE).index("noteId").getAll(noteId))) as Snapshot[],
    remove: async (ids) => { const tx = (await getDb()).transaction(STORE, "readwrite"); for (const id of ids) tx.objectStore(STORE).delete(id); await done(tx); },
    patch: async (id, p) => {
      const tx = (await getDb()).transaction(STORE, "readwrite");
      const s = tx.objectStore(STORE);
      const found = (await wrap(s.get(id))) as Snapshot | undefined;
      if (found) s.put({ ...found, ...p });
      await done(tx);
    },
  };
}

type Listener = () => void;

export function createHistory(db: HistoryDb, clock: () => number = Date.now) {
  const listeners = new Set<Listener>();
  const notify = () => listeners.forEach((l) => l());
  let seq = 0;

  const newest = (all: Snapshot[]) => all.reduce<Snapshot | null>((best, s) => (!best || s.t > best.t ? s : best), null);

  return {
    subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },

    /** All versions of a note, newest first. */
    async list(noteId: string): Promise<Snapshot[]> {
      try { return (await db.list(noteId)).sort((a, b) => b.t - a.t); } catch { return []; }
    },

    /**
     * Saves the note as it is now. Nothing is saved when it is empty or the same as the latest version
     * (unless `force`, used for named versions). Returns the new version, or null.
     */
    async capture(noteId: string, content: string, reason: Reason, opts: { name?: string; force?: boolean } = {}): Promise<Snapshot | null> {
      try {
        if (isEmptyNote(content)) return null;
        const html = bodyOf(content);
        const all = await db.list(noteId);
        const last = newest(all);
        if (last && last.html === html && !opts.force) return null;
        const t = Math.max(clock(), (last?.t ?? 0) + 1);
        const snap: Snapshot = { id: `${noteId}:${t}:${seq++}`, noteId, t, html, words: wordCount(html), reason };
        const name = opts.name?.trim().slice(0, LIMITS.name);
        if (name) snap.name = name;
        await db.add(snap);
        const drop = pruneIds([...all, snap], clock());
        if (drop.length) await db.remove(drop);
        notify();
        return snap;
      } catch {
        return null; // storage full or unavailable: history is a bonus, never an error
      }
    },

    async setKeep(id: string, keep: boolean) { try { await db.patch(id, { keep }); notify(); } catch { /* ignore */ } },
    async rename(id: string, name: string) { try { await db.patch(id, { name: name.trim().slice(0, LIMITS.name) || undefined }); notify(); } catch { /* ignore */ } },
    async remove(id: string) { try { await db.remove([id]); notify(); } catch { /* ignore */ } },
  };
}

export type History = ReturnType<typeof createHistory>;
let shared: History | null = null;
/** The one history the app shares. */
export function getHistory(): History {
  return (shared ??= createHistory(typeof indexedDB === "undefined" ? memoryHistoryDb() : indexedHistoryDb()));
}
