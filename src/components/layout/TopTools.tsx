"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Focus, Search, Tag, Target, Timer } from "lucide-react";
import { Menu } from "@/components/ui/Menu";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/export/exportNote";
import { IconButton } from "@/components/ui/IconButton";
import { FocusPanel } from "@/components/tools/FocusPanel";
import { GoalPanel } from "@/components/tools/GoalPanel";
import { TagsPanel } from "@/components/tools/TagsPanel";
import { TimerPanel } from "@/components/tools/TimerPanel";
import type { TagCount } from "@/lib/tags";
import type { TimerApi } from "@/hooks/useTimer";
import { formatClock } from "@/lib/timer";
import { useModKey } from "@/hooks/useModKey";
import { cn } from "@/lib/utils";

type Tool = "goal" | "tags" | "focus" | "timer";

interface TopToolsProps {
  hasNote: boolean;
  goal: number | null;
  words: number;
  onGoalChange: (goal: number | null) => void;
  dim: boolean;
  onDimChange: (dim: boolean) => void;
  onStartFocus: () => void;
  typewriter: boolean;
  onTypewriterChange: (on: boolean) => void;
  slash: boolean;
  onSlashChange: (on: boolean) => void;
  symbolKeys: boolean;
  onSymbolKeysChange: (on: boolean) => void;
  quiet: boolean;
  onQuietChange: (on: boolean) => void;
  timer: TimerApi;
  tags: string[];
  allTags: TagCount[];
  onTagsChange: (tags: string[]) => void;
  /** Find and replace in the open note. */
  findOpen: boolean;
  onExport: (format: ExportFormat) => void;
  onFind: () => void;
}

/** The find, tags, goal, focus and timer buttons in the top bar. Each opens a small panel underneath. */
export function TopTools({ hasNote, goal, words, onGoalChange, dim, onDimChange, onStartFocus, typewriter, onTypewriterChange, slash, onSlashChange, symbolKeys, onSymbolKeysChange, quiet, onQuietChange, timer, tags, allTags, onTagsChange, findOpen, onFind, onExport }: TopToolsProps) {
  const mod = useModKey();
  const [open, setOpen] = useState<Tool | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [exportAnchor, setExportAnchor] = useState<DOMRect | null>(null);

  // Panels close when you click or tap outside them, or press Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (tool: Tool) => setOpen((o) => (o === tool ? null : tool));
  const timing = timer.state.status === "running" || timer.state.status === "paused";

  return (
    <div ref={rootRef} className="flex items-center">
      <IconButton icon={Search} label="Find and replace" shortcut={`${mod}+F`} active={findOpen} disabled={!hasNote} onClick={onFind} />
      <IconButton icon={Download} label="Export note" disabled={!hasNote} active={exportAnchor !== null} onClick={(e) => setExportAnchor(e.currentTarget.getBoundingClientRect())} />
      {exportAnchor && (
        <Menu
          anchor={exportAnchor}
          label="Export this note as"
          onClose={() => setExportAnchor(null)}
          items={[
            { kind: "heading", label: "Export this note as" },
            ...EXPORT_FORMATS.map((f) => ({ kind: "item" as const, label: f.label, onSelect: () => onExport(f.id) })),
          ]}
        />
      )}
      <IconButton icon={Tag} label="Tags" active={open === "tags"} onClick={() => toggle("tags")} />
      <IconButton icon={Target} label="Writing goal" active={open === "goal"} onClick={() => toggle("goal")} />
      <IconButton icon={Focus} label="Focus mode" active={open === "focus"} onClick={() => toggle("focus")} />
      <div className="flex items-center">
        <IconButton icon={Timer} label="Writing timer" active={open === "timer" || timing} onClick={() => toggle("timer")} />
        {timing && (
          <button
            type="button"
            onClick={() => toggle("timer")}
            className={cn("-ml-1 mr-1 text-xs tabular-nums", timer.state.status === "paused" ? "text-muted" : "text-ink")}
            aria-label={`Timer: ${formatClock(timer.remaining)} left`}
          >
            {formatClock(timer.remaining)}
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-3 top-full z-30 mt-1 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-paper p-4 shadow-lg">
          {open === "tags" && <TagsPanel hasNote={hasNote} tags={tags} allTags={allTags} onChange={onTagsChange} />}
          {open === "goal" && <GoalPanel hasNote={hasNote} goal={goal} words={words} onChange={onGoalChange} />}
          {open === "focus" && (
            <FocusPanel
              dim={dim}
              onDimChange={onDimChange}
              disabled={!hasNote}
              typewriter={typewriter}
              onTypewriterChange={onTypewriterChange}
              slash={slash}
              onSlashChange={onSlashChange}
              symbolKeys={symbolKeys}
              onSymbolKeysChange={onSymbolKeysChange}
              quiet={quiet}
              onQuietChange={onQuietChange}
              onStart={() => { setOpen(null); onStartFocus(); }}
            />
          )}
          {open === "timer" && <TimerPanel timer={timer} />}
        </div>
      )}
    </div>
  );
}
