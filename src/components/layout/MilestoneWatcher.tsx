"use client";
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { useWritingRecord } from "@/hooks/useWritingRecord";
import { useNoteStats } from "@/hooks/useNoteStats";
import { RARITY_LABEL, milestones, rankFor, recordAchievements, totalPoints, type Rarity } from "@/lib/stats/record";
import { rarityStyle } from "./Rarity";

/** Keeps the milestone list up to date and shows a short message when a new one is reached (unless celebrations are off). Draws nothing otherwise. */
export function MilestoneWatcher({ nodes, disabled }: { nodes: WorkspaceNode[]; disabled?: boolean }) {
  const { record, ready, update } = useWritingRecord();
  const stats = useNoteStats(nodes);
  const [message, setMessage] = useState<{ names: string; rarity: Rarity; points: number; rank: string | null } | null>(null);

  useEffect(() => {
    // Wait for the first sync, so a milestone another device already marked is not announced again, and for a real word count.
    if (!ready || stats.words === 0) return;
    const now = new Date();
    const all = milestones(record, stats, now);
    const { record: next, announce } = recordAchievements(record, all, now);
    if (next === record) return;
    // Work from the newest copy, so words written in the meantime are not overwritten.
    update((cur) => recordAchievements(cur, milestones(cur, stats, now), now).record);
    if (announce.length && record.settings.celebrate) {
      const order: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary", "secret"];
      const top = announce.reduce((a, m) => (order.indexOf(m.rarity) > order.indexOf(a) ? m.rarity : a), announce[0].rarity);
      const gained = announce.reduce((sum, m) => sum + m.points, 0);
      const before = rankFor(totalPoints(all) - gained).title;
      const after = rankFor(totalPoints(all)).title;
      setMessage({ names: announce.map((m) => m.title).join(", "), rarity: top, points: gained, rank: after !== before ? after : null });
    }
  }, [ready, stats, record, update]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(t);
  }, [message]);

  if (!message || disabled) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <button
        type="button"
        role="status"
        onClick={() => setMessage(null)}
        className="pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-raised px-4 py-3 text-left shadow-lg"
      >
        <span style={rarityStyle(message.rarity)} className="flex h-9 w-9 items-center justify-center rounded-full border"><Trophy className="h-4 w-4" strokeWidth={1.75} aria-hidden /></span>
        <span>
          <span className="block text-sm font-medium">{RARITY_LABEL[message.rarity]} milestone · +{message.points} points</span>
          <span className="block text-xs text-muted">{message.names}</span>
          {message.rank && <span className="block text-xs font-medium text-accent">New rank: {message.rank}</span>}
        </span>
      </button>
    </div>
  );
}
