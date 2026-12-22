"use client";
import { useEffect, useRef, useState } from "react";
import { CheckSquare, Code2, FileSymlink, Heading1, Heading2, Heading3, ImagePlus, List, ListOrdered, Minus, Omega, Pilcrow, Quote, Table as TableIcon, type LucideIcon } from "lucide-react";
import type { SlashState } from "@/lib/editor/slashExtension";
import { filterSlash, type SlashId } from "@/lib/editor/slashItems";
import { cn } from "@/lib/utils";

const ICONS: Record<SlashId, LucideIcon> = {
  h1: Heading1, h2: Heading2, h3: Heading3, paragraph: Pilcrow,
  bullet: List, numbered: ListOrdered, checklist: CheckSquare,
  quote: Quote, divider: Minus, code: Code2, table: TableIcon,
  picture: ImagePlus, notelink: FileSymlink, symbol: Omega,
};

const WIDTH = 288;
const HEIGHT = 300;

interface Props {
  state: SlashState;
  /** Lets the editor hand this menu the keys pressed while it is open. */
  registerKeys: (handler: ((e: KeyboardEvent) => boolean) | null) => void;
  onDismiss: () => void;
}

/** The menu that opens under the cursor when you type "/". */
export function SlashMenuView({ state, registerKeys, onDismiss }: Props) {
  const items = filterSlash(state.query, { inTable: state.inTable });
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ items, active, state, onDismiss });
  latest.current = { items, active, state, onDismiss };

  useEffect(() => setActive(0), [state.query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useEffect(() => {
    registerKeys((e) => {
      const { items: list, active: current, state: s, onDismiss: dismiss } = latest.current;
      if (e.key === "Escape") { dismiss(); return true; }
      if (!list.length) return false; // nothing matches: keys behave normally
      if (e.key === "ArrowDown") { setActive((i) => (i + 1) % list.length); return true; }
      if (e.key === "ArrowUp") { setActive((i) => (i - 1 + list.length) % list.length); return true; }
      if (e.key === "Enter" || e.key === "Tab") { s.pick(list[Math.min(current, list.length - 1)].id); return true; }
      return false;
    });
    return () => registerKeys(null);
  }, [registerKeys]);

  if (!state.rect || !items.length) return null;
  const viewH = window.visualViewport?.height ?? window.innerHeight;
  const left = Math.max(8, Math.min(state.rect.left, window.innerWidth - WIDTH - 8));
  const below = state.rect.bottom + 6 + HEIGHT <= viewH;
  const style = below ? { left, top: state.rect.bottom + 6 } : { left, bottom: window.innerHeight - state.rect.top + 6 };

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Insert a block"
      style={{ ...style, width: WIDTH, maxHeight: HEIGHT }}
      className="fixed z-40 overflow-y-auto rounded-xl border border-line bg-paper p-1.5 shadow-lg"
    >
      {items.map((item, i) => {
        const Icon = ICONS[item.id];
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={i === active}
            // Keep the cursor in the note while tapping.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => state.pick(item.id)}
            onMouseMove={() => setActive(i)}
            className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left [@media(hover:none)]:py-2.5", i === active ? "bg-hover" : "")}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-muted">
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm">{item.label}</span>
              <span className="block truncate text-xs text-muted">{item.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
