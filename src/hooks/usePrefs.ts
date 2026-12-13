"use client";
import { useEffect, useSyncExternalStore } from "react";
import { emptyPrefs, type Prefs } from "@/lib/prefs/prefs";
import { getPrefs, getStatus, startPrefsSync, subscribe, syncPrefs, updatePrefs, type PrefsStatus } from "@/lib/prefs/prefsStore";

const EMPTY = emptyPrefs();

/** Your synced settings (dictionary words, saved searches), kept up to date as they change. */
export function usePrefs(): { prefs: Prefs; status: PrefsStatus; update: typeof updatePrefs; syncNow: () => Promise<void> } {
  const prefs = useSyncExternalStore(subscribe, getPrefs, () => EMPTY);
  const status = useSyncExternalStore(subscribe, getStatus, () => "local" as PrefsStatus);
  useEffect(() => startPrefsSync(), []);
  return { prefs, status, update: updatePrefs, syncNow: syncPrefs };
}
