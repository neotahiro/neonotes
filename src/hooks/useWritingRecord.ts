"use client";
import { useEffect, useSyncExternalStore } from "react";
import { emptyRecord, type WritingRecord } from "@/lib/stats/record";
import { getRecord, getStatus, isReady, startRecordSync, subscribe, syncRecord, updateRecord, type RecordStatus } from "@/lib/stats/recordStore";

const EMPTY = emptyRecord();

/** The writing record, kept up to date as it changes (and as it syncs). */
export function useWritingRecord(): { record: WritingRecord; status: RecordStatus; ready: boolean; update: typeof updateRecord; syncNow: () => Promise<void> } {
  const record = useSyncExternalStore(subscribe, getRecord, () => EMPTY);
  const status = useSyncExternalStore(subscribe, getStatus, () => "local" as RecordStatus);
  const ready = useSyncExternalStore(subscribe, isReady, () => false);
  useEffect(() => startRecordSync(), []);
  return { record, status, ready, update: updateRecord, syncNow: syncRecord };
}
