"use client";
import { useCallback, useEffect, useState } from "react";
import { clampSidebarWidth, parseSidebarWidth, SIDEBAR_DEFAULT } from "@/lib/sidebarWidth";

const KEY = "noenotes-sidebar-width";

/** The sidebar's width on a computer. It is remembered on this device. */
export function useSidebarWidth() {
  const [width, setWidth] = useState(SIDEBAR_DEFAULT);

  // Read after the page loads, so the server and the browser draw the same thing first.
  useEffect(() => {
    try {
      setWidth(parseSidebarWidth(localStorage.getItem(KEY)));
    } catch { /* storage unavailable */ }
  }, []);

  const save = useCallback((value: number) => {
    try { localStorage.setItem(KEY, String(value)); } catch { /* storage unavailable */ }
  }, []);

  /** Follows the pointer while dragging (not saved yet). */
  const change = useCallback((value: number) => setWidth(clampSidebarWidth(value)), []);

  /** Saves the width once the drag ends. */
  const commit = useCallback((value: number) => {
    const next = clampSidebarWidth(value);
    setWidth(next);
    save(next);
  }, [save]);

  const reset = useCallback(() => commit(SIDEBAR_DEFAULT), [commit]);

  return { width, change, commit, reset };
}
