import { call, SyncError } from "../sync/remote";
import { emptyPrefs, mergePrefs, samePrefs, sanitizePrefs, withPersonalWords, LEGACY_TIME, type Prefs } from "./prefs";

/**
 * Your dictionary words and saved searches on this device, kept in step with the copy in Google Drive.
 * Changes are saved on the device straight away and shared with Drive a little later, so working offline is fine.
 */

export const PREFS_KEY = "noenotes-prefs";
const OLD_DICT_KEY = "noenotes-dictionary"; // words from before syncing existed
export type PrefsStatus = "local" | "syncing" | "synced" | "offline" | "signin";

const SYNC_DELAY = 8_000;
const FIRST_SYNC_DELAY = 3_000;

type Listener = () => void;
const listeners = new Set<Listener>();
let prefs: Prefs | null = null;
let status: PrefsStatus = "local";
let dirty = false;
let syncing = false;
let started = false;
let syncTimer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((l) => l());
export const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };

function save() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs ?? emptyPrefs())); } catch { /* private mode: kept in memory only */ }
}

export function getPrefs(): Prefs {
  if (prefs) return prefs;
  let loaded = emptyPrefs();
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) loaded = sanitizePrefs(JSON.parse(raw));
    else {
      const old = localStorage.getItem(OLD_DICT_KEY);
      const list: unknown = old ? JSON.parse(old) : [];
      if (Array.isArray(list)) loaded = withPersonalWords(loaded, list.filter((x): x is string => typeof x === "string"), LEGACY_TIME);
    }
  } catch { /* start fresh */ }
  prefs = loaded;
  return prefs;
}

export const getStatus = () => status;

function setStatus(next: PrefsStatus) {
  if (status !== next) { status = next; notify(); }
}

function syncSoon(delay = SYNC_DELAY) {
  if (syncTimer !== undefined) return;
  syncTimer = setTimeout(() => { syncTimer = undefined; void syncPrefs(); }, delay);
}

/** Changes the settings, saves them on this device and schedules a share with Drive. */
export function updatePrefs(change: (current: Prefs) => Prefs): void {
  const current = getPrefs();
  const next = change(current);
  if (next === current) return;
  prefs = next;
  dirty = true;
  save();
  notify();
  syncSoon();
}

/** Pulls the Drive copy, merges it with this one, and pushes the result back if Drive was behind. */
export async function syncPrefs(): Promise<void> {
  if (syncing) return;
  syncing = true;
  dirty = false;
  setStatus("syncing");
  try {
    const remote = await call<{ content: string | null }>("/api/drive/prefs");
    let remotePrefs = emptyPrefs();
    if (remote.content) {
      try { remotePrefs = sanitizePrefs(JSON.parse(remote.content)); } catch { /* unreadable: treat as empty and overwrite */ }
    }
    const local = getPrefs(); // read after waiting, so anything changed meanwhile is included
    const merged = mergePrefs(local, remotePrefs);
    if (!samePrefs(merged, local)) { prefs = merged; save(); notify(); }
    if (remote.content === null || !samePrefs(merged, remotePrefs)) {
      await call("/api/drive/prefs", { method: "PUT", body: JSON.stringify({ content: JSON.stringify(merged) }) });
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

/** Starts syncing: soon after the app opens, when the connection returns, and when the app comes back to the front. Safe to call many times. */
export function startPrefsSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  getPrefs();
  syncSoon(FIRST_SYNC_DELAY);
  window.addEventListener("online", () => void syncPrefs());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (dirty) void syncPrefs(); }
    else void syncPrefs();
  });
}
