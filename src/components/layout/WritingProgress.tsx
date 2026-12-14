"use client";
import { useEffect, useMemo, useState } from "react";
import { Lock, Trophy, X } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { useWritingRecord } from "@/hooks/useWritingRecord";
import { useNoteStats } from "@/hooks/useNoteStats";
import {
  GOAL_LIMITS, MILESTONE_GROUPS, bestDay, currentStreak, dayTotals, daysWrittenThisWeek, formatDay, heatmap, longestStreak, milestones, updateSettings,
  wordsThisWeek, wordsWithPrefix, EARLIER, rankFor, totalPoints, type Milestone, type Rarity,
} from "@/lib/stats/record";
import { dayKey } from "@/lib/stats/activity";
import { cn } from "@/lib/utils";
import { Heatmap, HeatLegend } from "./Heatmap";
import { RarityChip, rarityAccent, rarityStyle } from "./Rarity";

interface Props {
  open: boolean;
  nodes: WorkspaceNode[];
  onClose: () => void;
}

const NONE: WorkspaceNode[] = [];
const n = (v: number) => v.toLocaleString("en-US");
const STATUS_TEXT = {
  local: "Saved on this device.",
  syncing: "Syncing with Google Drive…",
  synced: "Shared across your devices through Google Drive.",
  offline: "Saved on this device. It will sync when you are back online.",
  signin: "Sign in again to share this across your devices.",
} as const;

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.min(value, max)} aria-valuemin={0} aria-valuemax={max} className="h-2 overflow-hidden rounded-full bg-hover">
      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}

function MilestoneRow({ m }: { m: Milestone }) {
  const when = m.when === EARLIER ? "Reached before tracking began" : m.when ? `Reached ${formatDay(m.when)}` : m.reached ? "Reached" : null;
  const hidden = m.secret && !m.reached;
  return (
    <li className="flex items-start gap-3 rounded-lg border border-line px-3 py-3" style={m.reached ? { borderLeft: `3px solid ${rarityAccent(m.rarity)}` } : undefined}>
      <span
        className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", !m.reached && "bg-hover text-muted")}
        style={m.reached ? rarityStyle(m.rarity) : undefined}
      >
        {hidden ? <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden /> : <Trophy className="h-4 w-4" strokeWidth={1.75} aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <p className="text-sm font-medium">{hidden ? "Secret milestone" : m.title}</p>
          <RarityChip rarity={m.rarity} points={m.points} />
        </div>
        <p className="text-xs text-muted">{hidden ? (m.hint ?? "Keep writing to discover it.") : m.detail}</p>
        {m.reached ? (
          <p className="mt-1 text-xs" style={{ color: `color-mix(in srgb, ${rarityAccent(m.rarity)} 70%, var(--ink))` }}>{when}</p>
        ) : hidden ? null : (
          <div className="mt-2 space-y-1">
            <Bar value={m.current} max={m.target} label={`${m.title} progress`} />
            <p className="text-xs text-muted">{n(m.current)} of {n(m.target)}</p>
          </div>
        )}
      </div>
    </li>
  );
}

const RARITY_ORDER: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary", "secret"];

/** Your writer rank and points, and how many of each rarity you have. */
function RankCard({ list }: { list: Milestone[] }) {
  const points = totalPoints(list);
  const rank = rankFor(points);
  const reached = list.filter((m) => m.reached).length;
  const span = rank.next ? rank.next.at - rank.from : 1;
  return (
    <div className="space-y-3 rounded-xl border border-line bg-raised px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Writer rank</p>
          <p className="font-serif text-xl font-semibold">{rank.title}</p>
        </div>
        <p className="text-sm tabular-nums"><span className="font-semibold">{n(points)}</span> points · {reached} of {list.length} milestones</p>
      </div>
      {rank.next ? (
        <div className="space-y-1">
          <Bar value={points - rank.from} max={span} label={`Progress to ${rank.next.title}`} />
          <p className="text-xs text-muted">{n(rank.next.at - points)} points to {rank.next.title}</p>
        </div>
      ) : (
        <p className="text-xs text-muted">The highest rank. There is always more to write.</p>
      )}
      <ul className="flex flex-wrap gap-1.5" aria-label="Milestones by rarity">
        {RARITY_ORDER.map((r) => {
          const all = list.filter((m) => m.rarity === r);
          if (!all.length) return null;
          return (
            <li key={r} style={rarityStyle(r)} className="rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize leading-none">
              {r} {all.filter((m) => m.reached).length}/{all.length}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Writing progress: a year of writing at a glance, your goals, and the milestones you have reached. */
export function WritingProgress({ open, nodes, onClose }: Props) {
  const { record, status, update, syncNow } = useWritingRecord();
  const stats = useNoteStats(open ? nodes : NONE, 0);
  const [show, setShow] = useState<"all" | "reached" | "todo">("all");
  const [tab, setTab] = useState<"overview" | "milestones">("overview");
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab("overview");
    setPicked(null);
    void syncNow(); // bring in what the other devices wrote
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const today = new Date();
  const todayKey = dayKey(today);
  const totals = useMemo(() => dayTotals(record), [record]);
  const { dailyGoal, weeklyDays, celebrate } = record.settings;
  const columns = useMemo(() => heatmap(totals, new Date(), dailyGoal), [totals, dailyGoal]);
  const list = useMemo(() => milestones(record, stats, new Date()), [record, stats]);
  if (!open) return null;

  const month = todayKey.slice(0, 7);
  const best = bestDay(totals);
  const doneToday = totals.get(todayKey) ?? 0;
  const pickedDay = picked ?? todayKey;
  const tile = (label: string, value: string, sub?: string) => (
    <div className="rounded-lg border border-line px-3 py-2.5">
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
      {sub && <p className="text-[11px] text-muted">{sub}</p>}
    </div>
  );
  const input = "h-9 w-24 rounded-lg border border-line bg-paper px-2 text-sm tabular-nums";

  return (
    <div className="fixed inset-0 z-50 flex justify-center sm:p-4 sm:pt-[6vh]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="wp-title" className="relative flex h-dvh w-full max-w-3xl flex-col bg-paper shadow-xl sm:h-auto sm:max-h-[88dvh] sm:rounded-xl sm:border sm:border-line">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 id="wp-title" className="font-serif text-xl font-semibold">Writing progress</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-2 text-muted hover:bg-hover hover:text-ink">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <div role="tablist" aria-label="Writing progress" className="flex gap-1 border-b border-line px-4 pt-2">
          {(["overview", "milestones"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("-mb-px border-b-2 px-3 py-2 text-sm capitalize", tab === t ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink")}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === "overview" ? (
            <div className="space-y-6">
              <section aria-label="Your year">
                <Heatmap columns={columns} selected={picked} onSelect={(d) => setPicked(d)} />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm" aria-live="polite">
                    <span className="font-medium">{formatDay(pickedDay)}</span>
                    <span className="text-muted"> · {n(totals.get(pickedDay) ?? 0)} words</span>
                  </p>
                  <HeatLegend />
                </div>
              </section>

              <section className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Totals">
                {tile("Current streak", `${currentStreak(totals, today)} ${currentStreak(totals, today) === 1 ? "day" : "days"}`)}
                {tile("Longest streak", `${longestStreak(totals)} ${longestStreak(totals) === 1 ? "day" : "days"}`)}
                {tile("Best day", best ? n(best.words) : "–", best ? formatDay(best.day) : undefined)}
                {tile("This week", n(wordsThisWeek(totals, today)))}
                {tile("This month", n(wordsWithPrefix(totals, month)))}
                {tile("This year", n(wordsWithPrefix(totals, todayKey.slice(0, 4))))}
              </section>

              <section aria-label="Goals" className="space-y-4 rounded-xl border border-line p-4">
                <h3 className="text-sm font-semibold">Goals</h3>
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span>Today</span>
                    <span className="tabular-nums text-muted">{n(doneToday)} of {n(dailyGoal)} words</span>
                  </div>
                  <Bar value={doneToday} max={dailyGoal} label="Words today" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span>This week</span>
                    <span className="tabular-nums text-muted">{daysWrittenThisWeek(totals, today)} of {weeklyDays} days written</span>
                  </div>
                  <Bar value={daysWrittenThisWeek(totals, today)} max={weeklyDays} label="Days written this week" />
                </div>
                <div className="flex flex-wrap items-end gap-x-5 gap-y-3 border-t border-line pt-3">
                  <label className="text-xs text-muted">
                    <span className="mb-1 block">Daily goal (words)</span>
                    <input
                      type="number" inputMode="numeric" className={input} min={GOAL_LIMITS.dailyGoal[0]} max={GOAL_LIMITS.dailyGoal[1]} step={50}
                      defaultValue={dailyGoal} key={`dg${dailyGoal}`}
                      onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== dailyGoal) update((r) => updateSettings(r, { dailyGoal: v })); else e.target.value = String(dailyGoal); }}
                    />
                  </label>
                  <label className="text-xs text-muted">
                    <span className="mb-1 block">Writing days per week</span>
                    <select className={input} value={weeklyDays} onChange={(e) => update((r) => updateSettings(r, { weeklyDays: Number(e.target.value) }))}>
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-sm">
                    <input type="checkbox" checked={celebrate} onChange={(e) => update((r) => updateSettings(r, { celebrate: e.target.checked }))} className="h-4 w-4 accent-[var(--accent)]" />
                    Celebrate milestones
                  </label>
                </div>
              </section>
              <p className="text-xs text-muted">
                Words are counted as you add them; deleting doesn’t count, and a big paste doesn’t either. The record starts from when this feature was installed. {STATUS_TEXT[status]}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <RankCard list={list} />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div role="group" aria-label="Show" className="flex gap-1 rounded-lg bg-hover p-0.5 text-xs">
                  {([["all", "All"], ["reached", "Reached"], ["todo", "Not yet"]] as const).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={cn("rounded-md px-2.5 py-1", show === id ? "bg-paper font-medium shadow-sm" : "text-muted hover:text-ink")}>{label}</button>
                  ))}
                </div>
              </div>
              {MILESTONE_GROUPS.map((g) => {
                const all = list.filter((m) => m.group === g.id);
                const shown = all.filter((m) => (show === "all" ? true : show === "reached" ? m.reached : !m.reached));
                if (!shown.length) return null;
                return (
                  <section key={g.id} aria-label={g.title}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                      {g.title} <span className="font-normal normal-case tracking-normal">· {all.filter((m) => m.reached).length} of {all.length}</span>
                    </h3>
                    <ul className="space-y-2">{shown.map((m) => <MilestoneRow key={m.id} m={m} />)}</ul>
                  </section>
                );
              })}
              {show !== "all" && !list.some((m) => (show === "reached" ? m.reached : !m.reached)) && (
                <p className="text-sm text-muted">{show === "reached" ? "Nothing reached yet. Keep writing." : "You have reached every milestone."}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
