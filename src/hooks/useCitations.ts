"use client";
import { useEffect, useSyncExternalStore } from "react";
import { emptyLibrary, type Library } from "@/lib/citations/source";
import { getLibrary, getStatus, startCitationSync, subscribe, syncLibrary, type CitationStatus } from "@/lib/citations/citationStore";

const EMPTY = emptyLibrary();

/** Your library of sources, kept up to date as it changes (on this device or from another). */
export function useCitations(): { library: Library; status: CitationStatus; syncNow: () => Promise<void> } {
  const library = useSyncExternalStore(subscribe, getLibrary, () => EMPTY);
  const status = useSyncExternalStore(subscribe, getStatus, () => "local" as CitationStatus);
  useEffect(() => startCitationSync(), []);
  return { library, status, syncNow: syncLibrary };
}
