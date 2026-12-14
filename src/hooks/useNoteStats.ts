"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceNode } from "@/lib/types";
import { buildRecords, tagsOf, type SearchRecord } from "@/lib/search/search";
import { countWordsIn } from "@/lib/stats/stats";
import { countInContent, depthOf, exactCounts, type NoteCounts } from "@/lib/stats/noteCounts";
import { NO_STATS, type NoteStats } from "@/lib/stats/record";
import { liveSearches, personalWords } from "@/lib/prefs/prefs";
import { getPrefs, subscribe } from "@/lib/prefs/prefsStore";

/** Counts across all notes, for the milestones. Recounted a few seconds after the notes stop changing (only changed notes are re-read). */
export function useNoteStats(nodes: WorkspaceNode[], delay = 3000): NoteStats {
  const cache = useRef(new Map<string, { key: string; record: SearchRecord }>());
  const notes = useRef(new Map<string, { key: string; counts: NoteCounts }>());
  const [stats, setStats] = useState<NoteStats>(NO_STATS);
  const [prefsTick, setPrefsTick] = useState(0);
  useEffect(() => subscribe(() => setPrefsTick((n) => n + 1)), []);
  useEffect(() => {
    const t = setTimeout(() => {
      const records = buildRecords(nodes, cache.current);
      const words = records.map((r) => countWordsIn(r.text));
      let footnotes = 0, links = 0, mostLinks = 0, quotes = 0, comments = 0, replies = 0;
      const linked = new Set<string>();
      for (const n of nodes) {
        if (n.kind !== "doc") continue;
        const key = `${n.updatedAt}|${n.content.length}`;
        let hit = notes.current.get(n.id);
        if (!hit || hit.key !== key) {
          hit = { key, counts: countInContent(n.content) };
          notes.current.set(n.id, hit);
        }
        const c = hit.counts;
        footnotes += c.footnotes;
        links += c.linkIds.length;
        mostLinks = Math.max(mostLinks, c.linkIds.length);
        c.linkIds.forEach((id) => linked.add(id));
        quotes += c.quotes;
        comments += c.comments;
        replies += c.replies;
      }
      const parents = new Map(nodes.map((n) => [n.id, n.parentId] as const));
      const prefs = getPrefs();
      setStats({
        words: words.reduce((a, b) => a + b, 0),
        notes: records.length,
        longestNote: words.reduce((a, b) => Math.max(a, b), 0),
        tags: tagsOf(records).length,
        footnotes,
        longNotes: words.filter((w) => w >= 5000).length,
        folders: nodes.filter((n) => n.kind === "folder").length,
        depth: nodes.filter((n) => n.kind === "doc").reduce((d, n) => Math.max(d, depthOf(n.id, parents)), 0),
        links,
        mostLinks,
        linkedNotes: linked.size,
        quotes,
        comments,
        replies,
        questionNotes: records.filter((r) => r.text.includes("?")).length,
        exactWords: exactCounts(words),
        dictionaryWords: personalWords(prefs).length,
        savedSearches: liveSearches(prefs).length,
      });
    }, delay);
    return () => clearTimeout(t);
  }, [nodes, delay, prefsTick]);
  return stats;
}
