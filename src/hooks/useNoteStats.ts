"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceNode } from "@/lib/types";
import { buildRecords, tagsOf, type SearchRecord } from "@/lib/search/search";
import { countWordsIn } from "@/lib/stats/stats";
import { NO_STATS, type NoteStats } from "@/lib/stats/record";

/** Counts across all notes, for the milestones. Recounted a few seconds after the notes stop changing (only changed notes are re-read). */
export function useNoteStats(nodes: WorkspaceNode[], delay = 3000): NoteStats {
  const cache = useRef(new Map<string, { key: string; record: SearchRecord }>());
  const notes = useRef(new Map<string, { key: string; footnotes: number }>());
  const [stats, setStats] = useState<NoteStats>(NO_STATS);
  useEffect(() => {
    const t = setTimeout(() => {
      const records = buildRecords(nodes, cache.current);
      const words = records.map((r) => countWordsIn(r.text));
      let footnotes = 0;
      for (const n of nodes) {
        if (n.kind !== "doc") continue;
        const key = `${n.updatedAt}|${n.content.length}`;
        let hit = notes.current.get(n.id);
        if (!hit || hit.key !== key) {
          hit = { key, footnotes: (n.content.match(/data-footnote-id=/g) ?? []).length };
          notes.current.set(n.id, hit);
        }
        footnotes += hit.footnotes;
      }
      setStats({
        words: words.reduce((a, b) => a + b, 0),
        notes: records.length,
        longestNote: words.reduce((a, b) => Math.max(a, b), 0),
        tags: tagsOf(records).length,
        footnotes,
      });
    }, delay);
    return () => clearTimeout(t);
  }, [nodes, delay]);
  return stats;
}
