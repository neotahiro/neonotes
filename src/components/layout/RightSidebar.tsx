"use client";
import { ArrowLeft, History, PanelRightClose, SpellCheck, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { RAIL_TABS, type RailView } from "@/components/editor/railTabs";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Keeps the cursor in the note while buttons in the panel are pressed (text fields and menus still work normally). */
const keepSelection = (e: React.MouseEvent) => {
  if ((e.target as HTMLElement).closest("button")) e.preventDefault();
};

const LATER: { label: string; icon: LucideIcon }[] = [
  { label: "Spellcheck", icon: SpellCheck },
  { label: "Version history", icon: History },
];

interface RightSidebarProps {
  open: boolean;
  view: RailView;
  onView: (view: RailView) => void;
  onClose: () => void;
  /** Receives the element where the open tool draws itself. */
  host: (el: HTMLDivElement | null) => void;
}

/**
 * The right-hand side panel, the same width as the left sidebar. It opens on a list of tools; picking one shows it,
 * and the back arrow returns to the list. On a phone it is a sheet from the bottom.
 */
export function RightSidebar({ open, view, onView, onClose, host }: RightSidebarProps) {
  const wide = useMediaQuery("(min-width: 640px)");
  if (!open) return null;
  const title = view === "menu" ? "Tools" : RAIL_TABS.find((t) => t.id === view)?.label ?? "";

  const header = (
    <header className="flex h-12 shrink-0 items-center gap-1 px-2">
      {view !== "menu" && <IconButton icon={ArrowLeft} label="Back to all tools" onClick={() => onView("menu")} />}
      <h2 className="min-w-0 flex-1 truncate px-1.5 font-serif text-lg">{title}</h2>
      <IconButton icon={PanelRightClose} label="Hide side panel" onClick={onClose} />
    </header>
  );

  const body = (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
      {view === "menu" ? (
        <ul className="space-y-1.5 pt-1">
          {RAIL_TABS.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onView(t.id)}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-hover [@media(hover:none)]:py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-ink">
                  <t.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t.label}</span>
                  <span className="block truncate text-xs text-muted">{t.hint}</span>
                </span>
              </button>
            </li>
          ))}
          {LATER.map((t) => (
            <li key={t.label} aria-disabled className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 opacity-45">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line text-muted">
                <t.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t.label}</span>
                <span className="block text-xs text-muted">Coming later</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div ref={host} />
      )}
    </div>
  );

  if (wide) {
    return (
      <aside aria-label="Side panel" onMouseDown={keepSelection} className="quiet-bar flex h-full w-72 shrink-0 flex-col border-l border-line bg-sidebar">
        {header}
        {body}
      </aside>
    );
  }
  return (
    <aside
      aria-label="Side panel"
      onMouseDown={keepSelection}
      className="fixed inset-x-0 bottom-0 z-50 flex max-h-[55dvh] flex-col rounded-t-2xl border-t border-line bg-sidebar shadow-2xl"
    >
      {header}
      {body}
    </aside>
  );
}
