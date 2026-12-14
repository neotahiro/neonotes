/** The "Live sync" switch: while it is on, NeoNotes checks Google Drive for changes from your other devices every so often. On unless switched off. */
export const LIVE_KEY = "noenotes-live";
export const POLL_MS = 45_000;
/** How soon after coming back to the app (or its tab) it checks again. */
export const LIVE_RETURN_MS = 10_000;

export function isLiveSync(storage: Pick<Storage, "getItem"> = localStorage): boolean {
  try { return storage.getItem(LIVE_KEY) !== "0"; } catch { return true; }
}

export function setLiveSync(on: boolean, storage: Pick<Storage, "setItem"> = localStorage): void {
  try { storage.setItem(LIVE_KEY, on ? "1" : "0"); } catch { /* not remembered */ }
}
