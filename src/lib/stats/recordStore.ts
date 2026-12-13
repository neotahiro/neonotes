import { call, SyncError } from "../sync/remote";
import { getDeviceId } from "../sync/device";
import { readLegacyDays } from "./activityStore";
import { addDeviceWords, emptyRecord, mergeRecords, sameRecord, sanitizeRecord, withLegacyDays, type WritingRecord } from "./record";

/**
 * The writing record on this device, kept in step with the copy in Google Drive.
 * Changes are saved on the device straight away and shared with Drive a little later, so writing offline is fine.
 */

export const RECORD_KEY = "noenotes-record";
export type RecordStatus = "local" | "syncing" | "synced" | "offline" | "signin";

const SYNC_DELAY = 45_000;
const FIRST_SYNC_DELAY = 2_500;

type Listener = () => void;
const listeners = new Set<Listener>();
let rec: WritingRecord | null = null;
let status: RecordStatus = "local";
let ready = false; // true once the first sync attempt has finished (successfully or not)
let dirty = false;
let syncing = false;
let started = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let syncTimer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((l) => l());
export const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };

function persistNow() {
  saveTimer = undefined;
  try { localStorage.setItem(RECORD_KEY, JSON.stringify(rec ?? emptyRecord())); } catch { /* private mode: kept in memory only */ }
}

function persistSoon() {
  if (saveTimer === undefined) saveTimer = setTimeout(persistNow, 1000);
}

export function getRecord(): WritingRecord {
  if (rec) return rec;
  let loaded = emptyRecord();
  try {
    const raw = localStorage.getItem(RECORD_KEY);
    if (raw) loaded = sanitizeRecord(JSON.parse(raw));
    else {
      const legacy = readLegacyDays();
      if (legacy) loaded = withLegacyDays(loaded, getDeviceId(), legacy);
    }
  } catch { /* start fresh */ }
  rec = loaded;
  return rec;
}

export const getStatus = () => status;
export const isReady = () => ready;

function setStatus(next: RecordStatus) {
  if (status !== next) { status = next; notify(); }
}

function syncSoon(delay = SYNC_DELAY) {
  if (syncTimer !== undefined) return;
  syncTimer = setTimeout(() => { syncTimer = undefined; void syncRecord(); }, delay);
}

/** Changes the record, saves it on this device and schedules a share with Drive. */
export function updateRecord(change: (current: WritingRecord) => WritingRecord): void {
  const current = getRecord();
  const next = change(current);
  if (next === current) return;
  rec = next;
  dirty = true;
  persistSoon();
  notify();
  syncSoon();
}

/** Notes that `words` more words were written on this device today. */
export function recordWords(words: number): void {
  updateRecord((r) => addDeviceWords(r, getDeviceId(), words, new Date()));
}

/** Pulls the Drive copy, merges it with this one, and pushes the result back if Drive was behind. */
export async function syncRecord(): Promise<void> {
  if (syncing) return;
  syncing = true;
  dirty = false;
  setStatus("syncing");
  try {
    const remote = await call<{ content: string | null }>("/api/drive/record");
    let remoteRec = emptyRecord();
    if (remote.content) {
      try { remoteRec = sanitizeRecord(JSON.parse(remote.content)); } catch { /* unreadable: treat as empty and overwrite */ }
    }
    const local = getRecord(); // read after waiting, so anything written meanwhile is included
    const merged = mergeRecords(local, remoteRec);
    if (!sameRecord(merged, local)) { rec = merged; persistSoon(); notify(); }
    if (remote.content === null || !sameRecord(merged, remoteRec)) {
      await call("/api/drive/record", { method: "PUT", body: JSON.stringify({ content: JSON.stringify(merged) }) });
    }
    setStatus("synced");
  } catch (err) {
    setStatus(err instanceof SyncError && err.kind === "reauth" ? "signin" : "offline");
    dirty = true;
  } finally {
    syncing = false;
    if (!ready) { ready = true; notify(); }
    if (dirty) syncSoon();
  }
}

/** Starts syncing: once soon after the app opens, when the connection returns, and when the page is hidden. Safe to call many times. */
export function startRecordSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  getRecord();
  syncSoon(FIRST_SYNC_DELAY);
  window.addEventListener("online", () => void syncRecord());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      persistNow();
      if (dirty) void syncRecord();
    }
  });
}
