import { call, SyncError } from "../sync/remote";
import {
  dayKeyOf, emptyCapsules, mergeCapsules, openCapsule, removeArchived, sameCapsules, sanitizeCapsules, seal, setReflection,
  type Capsule, type Capsules, type SealInput, type SealResult,
} from "./capsule";

/**
 * Your time capsules on this device, kept in step with the copy in Google Drive.
 * A change is saved on the device at once and sent to Drive straight away (a seal waits for that), so a note sealed on
 * one device is locked on the others as soon as they next check.
 */

export const CAPSULES_KEY = "noenotes-capsules";
export type CapsuleStatus = "local" | "syncing" | "synced" | "offline" | "signin";

const SYNC_SOON = 1_200;
const POLL = 90_000;

type Listener = () => void;
const listeners = new Set<Listener>();
let state: Capsules | null = null;
let status: CapsuleStatus = "local";
let dirty = false;
let syncing = false;
let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((l) => l());
export const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const todayKey = (): string => dayKeyOf(new Date());

function save(): boolean {
  try { localStorage.setItem(CAPSULES_KEY, JSON.stringify(state ?? emptyCapsules())); return true; } catch { return false; }
}

export function getCapsules(): Capsules {
  if (state) return state;
  let loaded = emptyCapsules();
  try {
    const raw = localStorage.getItem(CAPSULES_KEY);
    if (raw) loaded = sanitizeCapsules(JSON.parse(raw));
  } catch { /* start fresh */ }
  state = loaded;
  return state;
}

export const getStatus = () => status;
function setStatus(next: CapsuleStatus) { if (status !== next) { status = next; notify(); } }

function syncSoon(delay = SYNC_SOON) {
  if (timer !== undefined) return;
  timer = setTimeout(() => { timer = undefined; void syncCapsules(); }, delay);
}

function replace(next: Capsules): boolean {
  const current = getCapsules();
  if (next === current) return false;
  state = next;
  dirty = true;
  save();
  notify();
  return true;
}

/** Changes the capsules, saves them on this device and schedules a share with Drive. */
export function updateCapsules(change: (current: Capsules) => Capsules): void {
  if (replace(change(getCapsules()))) syncSoon();
}

/** Pulls the Drive copy, merges it with this one, and pushes the result back if Drive was behind. Returns whether it worked. */
export async function syncCapsules(): Promise<boolean> {
  if (syncing) return false;
  syncing = true;
  dirty = false;
  setStatus("syncing");
  try {
    const remote = await call<{ content: string | null }>("/api/drive/capsules");
    let remoteState = emptyCapsules();
    if (remote.content) {
      try { remoteState = sanitizeCapsules(JSON.parse(remote.content)); } catch { /* unreadable: treat as empty and overwrite */ }
    }
    const local = getCapsules(); // read after waiting, so anything changed meanwhile is included
    const merged = mergeCapsules(local, remoteState);
    if (!sameCapsules(merged, local)) { state = merged; save(); notify(); }
    if (remote.content === null || !sameCapsules(merged, remoteState)) {
      await call("/api/drive/capsules", { method: "PUT", body: JSON.stringify({ content: JSON.stringify(merged) }) });
    }
    setStatus("synced");
    return true;
  } catch (err) {
    setStatus(err instanceof SyncError && err.kind === "reauth" ? "signin" : "offline");
    dirty = true;
    return false;
  } finally {
    syncing = false;
    if (dirty) syncSoon(30_000);
  }
}

/** Waits for any sync in progress, then syncs again, so what was just changed has certainly been sent. */
async function syncFully(): Promise<boolean> {
  for (let i = 0; i < 20 && syncing; i++) await new Promise((r) => setTimeout(r, 250));
  return syncCapsules();
}

export type SealOutcome = SealResult | { ok: false; reason: "storage" };

/**
 * Seals a note. Returns the result and whether Drive has it yet. If neither this device nor Drive could keep it,
 * the seal is undone and `storage` is returned, so a note is never left looking sealed with nothing behind it.
 */
export async function sealNote(input: SealInput): Promise<(SealOutcome & { synced?: boolean })> {
  const before = getCapsules();
  const result = seal(before, input, Date.now(), todayKey());
  if (!result.ok) return result;
  replace(result.capsules);
  const savedHere = save();
  const synced = await syncFully();
  if (!savedHere && !synced) {
    state = before;
    save();
    notify();
    return { ok: false, reason: "storage" };
  }
  return { ...result, synced };
}

/** Opens a capsule (only possible from its day on). Returns the opened capsule, or null. */
export function openSealed(id: string): Capsule | null {
  const next = openCapsule(getCapsules(), id, Date.now(), todayKey());
  if (!replace(next)) return null;
  syncSoon(300);
  return next.items[id] ?? null;
}

export function saveReflection(id: string, text: string): void {
  updateCapsules((c) => setReflection(c, id, text, Date.now()));
}

export function removeFromArchive(id: string): void {
  updateCapsules((c) => removeArchived(c, id));
}

/** Starts syncing: right away, when the connection returns, when the app comes back to the front, and now and then. Safe to call many times. */
export function startCapsuleSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  getCapsules();
  syncSoon(300);
  window.addEventListener("online", () => void syncCapsules());
  window.addEventListener("focus", () => void syncCapsules());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void syncCapsules(); });
  setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine !== false) void syncCapsules(); }, POLL);
}
