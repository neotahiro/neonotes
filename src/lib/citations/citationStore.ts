import { call, SyncError } from "../sync/remote";
import { emptyLibrary, mergeLibrary, removeSource, sameLibrary, sanitizeLibrary, saveSource, type Library, type Source } from "./source";

/**
 * Your library of sources on this device, kept in step with the copy in Google Drive.
 * Changes are saved on the device straight away and shared with Drive a few seconds later, so working offline is fine.
 */

export const CITATIONS_KEY = "noenotes-citations";
export type CitationStatus = "local" | "syncing" | "synced" | "offline" | "signin";

const SYNC_DELAY = 3_000;
const FIRST_SYNC_DELAY = 1_500;

type Listener = () => void;
const listeners = new Set<Listener>();
let library: Library | null = null;
let status: CitationStatus = "local";
let dirty = false;
let syncing = false;
let started = false;
let syncTimer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((l) => l());
export const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };

function save() {
  try { localStorage.setItem(CITATIONS_KEY, JSON.stringify(library ?? emptyLibrary())); } catch { /* private mode: kept in memory only */ }
}

export function getLibrary(): Library {
  if (library) return library;
  let loaded = emptyLibrary();
  try {
    const raw = localStorage.getItem(CITATIONS_KEY);
    if (raw) loaded = sanitizeLibrary(JSON.parse(raw));
  } catch { /* start fresh */ }
  library = loaded;
  return library;
}

export const getStatus = () => status;
function setStatus(next: CitationStatus) { if (status !== next) { status = next; notify(); } }

function syncSoon(delay = SYNC_DELAY) {
  if (syncTimer !== undefined) return;
  syncTimer = setTimeout(() => { syncTimer = undefined; void syncLibrary(); }, delay);
}

/** Changes the library, saves it on this device and schedules a share with Drive. */
export function updateLibrary(change: (current: Library) => Library): void {
  const current = getLibrary();
  const next = change(current);
  if (next === current) return;
  library = next;
  dirty = true;
  save();
  notify();
  syncSoon();
}

/** Adds a source or saves changes to one. */
export const putSource = (source: Source): void => updateLibrary((lib) => saveSource(lib, source, Date.now()));
export const deleteSource = (id: string): void => updateLibrary((lib) => removeSource(lib, id, Date.now()));

/** Pulls the Drive copy, merges it with this one, and pushes the result back if Drive was behind. */
export async function syncLibrary(): Promise<void> {
  if (syncing) return;
  syncing = true;
  dirty = false;
  setStatus("syncing");
  try {
    const remote = await call<{ content: string | null }>("/api/drive/citations");
    let remoteLib = emptyLibrary();
    if (remote.content) {
      try { remoteLib = sanitizeLibrary(JSON.parse(remote.content)); } catch { /* unreadable: treat as empty and overwrite */ }
    }
    const local = getLibrary(); // read after waiting, so anything changed meanwhile is included
    const merged = mergeLibrary(local, remoteLib);
    if (!sameLibrary(merged, local)) { library = merged; save(); notify(); }
    if (remote.content === null || !sameLibrary(merged, remoteLib)) {
      await call("/api/drive/citations", { method: "PUT", body: JSON.stringify({ content: JSON.stringify(merged) }) });
    }
    setStatus("synced");
  } catch (err) {
    setStatus(err instanceof SyncError && err.kind === "reauth" ? "signin" : "offline");
    dirty = true;
  } finally {
    syncing = false;
    if (dirty) syncSoon(30_000);
  }
}

/** Starts syncing: soon after it is first needed, when the connection returns, and when the app comes back to the front. Safe to call many times. */
export function startCitationSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  getLibrary();
  syncSoon(FIRST_SYNC_DELAY);
  window.addEventListener("online", () => void syncLibrary());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (dirty) void syncLibrary(); }
    else void syncLibrary();
  });
}
