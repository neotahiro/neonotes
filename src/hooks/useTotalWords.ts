"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceNode } from "@/lib/types";
import { buildRecords, type SearchRecord } from "@/lib/search/search";
import { countWordsIn } from "@/lib/stats/stats";

/** The number of words across all notes. Recounted a few seconds after the notes stop changing (only changed notes are re-read). */
export function useTotalWords(nodes: WorkspaceNode[], delay = 3000): number {
  const cache = useRef(new Map<string, { key: string; record: SearchRecord }>());
  const [total, setTotal] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setTotal(buildRecords(nodes, cache.current).reduce((sum, r) => sum + countWordsIn(r.text), 0));
    }, delay);
    return () => clearTimeout(t);
  }, [nodes, delay]);
  return total;
}
