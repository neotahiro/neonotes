/** Which sections of each note are folded, remembered on this device (not in the note, and not in Google Drive). */

export const FOLD_KEY = "noenotes-folds";
const MAX_NOTES = 300;
const MAX_KEYS = 200;

type Store = Record<string, string[]>;

function read(storage: Pick<Storage, "getItem">): Store {
  try {
    const raw = storage.getItem(FOLD_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [id, keys] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(keys)) out[id] = keys.filter((k): k is string => typeof k === "string").slice(0, MAX_KEYS);
    }
    return out;
  } catch {
    return {};
  }
}

export function loadFolds(noteId: string | undefined, storage: Pick<Storage, "getItem"> = localStorage): string[] {
  if (!noteId) return [];
  try { return read(storage)[noteId] ?? []; } catch { return []; }
}

export function saveFolds(noteId: string | undefined, keys: string[], storage: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  if (!noteId) return;
  try {
    const all = read(storage);
    delete all[noteId]; // re-added last, so the notes used most recently are the ones kept
    if (keys.length) all[noteId] = keys.slice(0, MAX_KEYS);
    const ids = Object.keys(all);
    for (const id of ids.slice(0, Math.max(0, ids.length - MAX_NOTES))) delete all[id];
    storage.setItem(FOLD_KEY, JSON.stringify(all));
  } catch { /* private mode: folds are just not remembered */ }
}
