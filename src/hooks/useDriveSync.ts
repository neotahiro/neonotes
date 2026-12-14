"use client";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { pullFromDrive, pushToDrive, type SyncEnv } from "@/lib/sync/engine";
import { isDirty } from "@/lib/sync/merge";
import { getDeviceId } from "@/lib/sync/device";
import { remoteApi, SyncError } from "@/lib/sync/remote";
import { isLiveSync, LIVE_RETURN_MS, POLL_MS } from "@/lib/sync/live";
import type { WorkspaceNode } from "@/lib/types";

export type DriveState = "idle" | "syncing" | "offline" | "reauth";

const SYNC_DELAY_MS = 1500;
const REFRESH_AFTER_MS = 60_000;
const DEFER_RETRY_MS = 8_000;

interface Args {
  ready: boolean;
  nodes: WorkspaceNode[];
  pendingDeletes: string[];
  nodesRef: MutableRefObject<WorkspaceNode[]>;
  pendingRef: MutableRefObject<string[]>;
  mutate: SyncEnv["mutate"];
  mutatePending: SyncEnv["mutatePending"];
  onRefreshed: (id: string) => void;
  onConflict: (copyName: string) => void;
  /** True while you are typing in this note, so another device's change to it waits. */
  isBusy?: (id: string) => boolean;
}

/** Keeps the workspace in step with Google Drive: pulls on start and when you return, pushes shortly after edits. */
export function useDriveSync(a: Args) {
  const { ready, nodes, pendingDeletes } = a;
  const [driveState, setDriveState] = useState<DriveState>("idle");
  const running = useRef(false);
  const rerun = useRef<{ pull: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failures = useRef(0);
  const lastPull = useRef(0);
  const stopped = useRef(false); // set when Drive access is lost; needs a fresh sign-in
  const started = useRef(false);
  const runRef = useRef<(pull: boolean, quiet?: boolean) => Promise<void>>(async () => {});
  const sawDefer = useRef(false);
  const deferTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasWork = nodes.some(isDirty) || pendingDeletes.length > 0;
  const hasWorkRef = useRef(hasWork);
  hasWorkRef.current = hasWork;

  // `quiet` is for the background checks of live sync: the top bar doesn't flash "Saving…", and a failed check is just tried again next time.
  runRef.current = async (withPull: boolean, quiet = false) => {
    if (stopped.current) return;
    if (running.current) {
      if (!quiet) rerun.current = { pull: (rerun.current?.pull ?? false) || withPull };
      return;
    }
    running.current = true;
    if (!quiet) setDriveState("syncing");
    const env: SyncEnv = {
      nodes: () => a.nodesRef.current,
      pending: () => a.pendingRef.current,
      mutate: a.mutate,
      mutatePending: a.mutatePending,
      onRefreshed: a.onRefreshed,
      onConflict: a.onConflict,
      deviceId: getDeviceId(),
      api: remoteApi,
      defer: (id) => {
        if (!a.isBusy?.(id)) return false;
        sawDefer.current = true;
        return true;
      },
    };
    sawDefer.current = false;
    try {
      if (withPull) {
        await pullFromDrive(env);
        lastPull.current = Date.now();
      }
      await pushToDrive(env);
      failures.current = 0;
      if (!quiet) setDriveState("idle");
      if (sawDefer.current) {
        // A change from another device is waiting until you stop typing: look again shortly.
        if (deferTimer.current) clearTimeout(deferTimer.current);
        deferTimer.current = setTimeout(() => void runRef.current(true, true), DEFER_RETRY_MS);
      }
    } catch (err) {
      if (err instanceof SyncError && err.kind === "reauth") {
        stopped.current = true;
        setDriveState("reauth");
      } else if (quiet) {
        // a background check that failed: the next one tries again
      } else {
        failures.current += 1;
        setDriveState("offline");
        if (timer.current) clearTimeout(timer.current);
        const delay = Math.min(60_000, 5_000 * 2 ** (failures.current - 1));
        timer.current = setTimeout(() => void runRef.current(withPull), delay);
      }
    } finally {
      running.current = false;
      const again = rerun.current;
      rerun.current = null;
      if (again && !stopped.current) void runRef.current(again.pull);
    }
  };

  // First sync as soon as the local data is loaded.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void runRef.current(true);
  }, [ready]);

  // Sync shortly after any change.
  useEffect(() => {
    if (!ready || stopped.current || !hasWork) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void runRef.current(false), SYNC_DELAY_MS);
  }, [nodes, pendingDeletes, ready, hasWork]);

  // Retry when the connection comes back; refresh when you return to the tab or the window.
  const retry = useCallback(() => void runRef.current(true), []);
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      const wait = isLiveSync() ? LIVE_RETURN_MS : REFRESH_AFTER_MS;
      if (Date.now() - lastPull.current > wait) retry();
    };
    window.addEventListener("online", retry);
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      if (timer.current) clearTimeout(timer.current);
      if (deferTimer.current) clearTimeout(deferTimer.current);
    };
  }, [retry]);

  // Live sync: while the app is open and in front, look for changes from your other devices every so often.
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible" || !isLiveSync() || stopped.current || running.current || hasWorkRef.current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void runRef.current(true, true).then(() => { lastPull.current = Date.now(); });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [ready]);

  // If Drive can't be reached, warn before the tab is closed with changes that exist only on this device.
  const atRisk = hasWork && (driveState === "offline" || driveState === "reauth");
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  return { driveState, hasWork, syncNow: retry };
}
