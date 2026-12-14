"use client";
import { useEffect, useSyncExternalStore } from "react";
import { emptyCapsules, type Capsules } from "@/lib/capsule/capsule";
import { getCapsules, getStatus, startCapsuleSync, subscribe, type CapsuleStatus } from "@/lib/capsule/capsuleStore";

const EMPTY = emptyCapsules();

/** Your time capsules, kept up to date as they change (on this device or from another). */
export function useCapsules(): { capsules: Capsules; status: CapsuleStatus } {
  const capsules = useSyncExternalStore(subscribe, getCapsules, () => EMPTY);
  const status = useSyncExternalStore(subscribe, getStatus, () => "local" as CapsuleStatus);
  useEffect(() => startCapsuleSync(), []);
  return { capsules, status };
}
