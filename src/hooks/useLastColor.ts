"use client";
import { useSyncExternalStore } from "react";
import { getLastColor, subscribeLastColor, type ColorKind } from "@/lib/editor/lastColors";

/** The colour last picked for text or highlight (null until one has been picked). */
export function useLastColor(kind: ColorKind): string | null {
  return useSyncExternalStore(subscribeLastColor, () => getLastColor(kind), () => null);
}
