"use client";
import { useEffect, type ReactNode } from "react";
import { Asterisk, Download, History, MessageSquare, Paintbrush, Plus, SpellCheck, Table as TableIcon, X, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export type RailTab = "format" | "insert" | "table" | "comments" | "footnote" | "export";

const TABS: { id: RailTab; label: string; icon: LucideIcon }[] = [
  { id: "format", label: "Format", icon: Paintbrush },
  { id: "insert", label: "Insert", icon: Plus },
  { id: "table", label: "Table", icon: TableIcon },
  { id: "comments", label: "Comments", icon: MessageSquare },
  { id: "footnote", label: "Footnote", icon: Asterisk },
  { id: "export", label: "Export", icon: Download },
];

/** Keeps the cursor in the note while buttons in the panel are pressed (text fields and menus still work normally). */
const keepSelection = (e: React.MouseEvent) => {
  if ((e.target as HTMLElement).closest("button")) e.preventDefault();
};

interface RightRailProps {
  tab: RailTab | null;
  onTab: (tab: RailTab | null) => void;
  /** What the open tab shows. */
  children: ReactNode;
}

/**
 * The side panel. On a computer: a thin strip of icons on the right that opens a panel beside the note.
 * On a phone: no strip. The toolbar's More button opens the same panel as a sheet from the bottom.
 */
export function RightRail({ tab, onTab, children }: RightRailProps) {
  const wide = useMediaQuery("(min-width: 640px)");
  const open = tab !== null;
  const title = TABS.find((t) => t.id === tab)?.label ?? "";

  useEffect(() => {
    if (!open || wide) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onTab(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, wide, onTab]);

  const head = (
    <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h2 className="font-serif text-xl">{title}</h2>
      <IconButton icon={X} label="Close panel" onClick={() => onTab(null)} />
    </div>
  );

  if (wide) {
    return (
      <div className="flex shrink-0">
        {open && (
          <aside aria-label={title} onMouseDown={keepSelection} className="flex w-80 flex-col overflow-hidden border-l border-line bg-sidebar">
            {head}
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{children}</div>
          </aside>
        )}
        <nav aria-label="Side panels" className="flex w-12 flex-col items-center gap-1 border-l border-line bg-sidebar py-2">
          {TABS.map((t) => (
            <IconButton key={t.id} size="lg" icon={t.icon} label={t.label} active={tab === t.id} onClick={() => onTab(tab === t.id ? null : t.id)} />
          ))}
          <span aria-hidden className="my-1 h-px w-6 bg-line" />
          <IconButton size="lg" icon={SpellCheck} label="Spellcheck (coming later)" disabled />
          <IconButton size="lg" icon={History} label="Version history (coming later)" disabled />
        </nav>
      </div>
    );
  }

  if (!open) return null;
  return (
    <aside
        aria-label={title}
        onMouseDown={keepSelection}
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[55dvh] flex-col rounded-t-2xl border-t border-line bg-sidebar shadow-2xl"
      >
        <div className="flex gap-1 overflow-x-auto px-3 pt-3" role="tablist" aria-label="Panels">
          {TABS.map((t) => (
            <IconButton key={t.id} size="lg" icon={t.icon} label={t.label} active={tab === t.id} onClick={() => onTab(t.id)} />
          ))}
        </div>
        {head}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">{children}</div>
      </aside>
  );
}
