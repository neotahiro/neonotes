"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { yearSuffixes } from "@/lib/citations/apa";
import { citationLabel, labelText } from "@/lib/citations/inText";
import { filterSources } from "@/lib/citations/search";
import { liveSources, type Source } from "@/lib/citations/source";
import type { CiteSuggestState } from "@/lib/editor/citeSuggestion";
import { useCitations } from "@/hooks/useCitations";
import { cn } from "@/lib/utils";

interface CiteMenuProps {
  state: CiteSuggestState;
  /** Lets the editor hand this menu the keys pressed while it is open. */
  registerKeys: (handler: ((e: KeyboardEvent) => boolean) | null) => void;
  onDismiss: () => void;
}

const WIDTH = 300;
const HEIGHT = 300;

const preview = (s: Source, mode: "paren" | "narr"): string => labelText(citationLabel([s], yearSuffixes([s]), { mode, locator: "", prefix: "" }));

/** The menu that opens under the cursor when you type "@": pick a source to cite. */
export function CiteMenu({ state, registerKeys, onDismiss }: CiteMenuProps) {
  const { library } = useCitations();
  const all = useMemo(() => liveSources(library), [library]);
  const items = useMemo(() => filterSources(all, state.query), [all, state.query]);
  const [active, setActive] = useState(0);
  const latest = useRef({ items, active, state, onDismiss });
  latest.current = { items, active, state, onDismiss };

  useEffect(() => setActive(0), [state.query]);

  useEffect(() => {
    registerKeys((e) => {
      const { items: list, active: current, state: s, onDismiss: dismiss } = latest.current;
      if (e.key === "ArrowDown") { setActive((i) => (list.length ? (i + 1) % list.length : 0)); return true; }
      if (e.key === "ArrowUp") { setActive((i) => (list.length ? (i - 1 + list.length) % list.length : 0)); return true; }
      if (e.key === "Enter" || e.key === "Tab") {
        const chosen = list[current];
        if (!chosen) return false;
        s.pick(chosen.id, e.shiftKey ? "narr" : "paren");
        return true;
      }
      if (e.key === "Escape") { dismiss(); return true; }
      return false;
    });
    return () => registerKeys(null);
  }, [registerKeys]);

  if (!state.rect || all.length === 0) return null;
  const viewH = window.visualViewport?.height ?? window.innerHeight;
  const left = Math.max(8, Math.min(state.rect.left, window.innerWidth - WIDTH - 8));
  const below = state.rect.bottom + 6 + HEIGHT <= viewH;
  const style = below ? { left, top: state.rect.bottom + 6 } : { left, bottom: window.innerHeight - state.rect.top + 6 };

  return (
    <div style={{ ...style, width: WIDTH, maxHeight: HEIGHT }} className="fixed z-40 overflow-y-auto rounded-xl border border-line bg-paper p-1.5 shadow-lg">
      <p className="px-2.5 pb-1 pt-0.5 text-xs text-muted">Cite a source</p>
      {items.length === 0 ? (
        <p className="px-2.5 py-2 text-sm text-muted">No matching source. Keep typing, or press Esc.</p>
      ) : (
        <ul role="listbox" aria-label="Sources" className="space-y-0.5">
          {items.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === active} className={cn("flex items-stretch gap-1 rounded-md transition-colors hover:bg-hover", i === active && "bg-hover")}>
              <button
                type="button"
                // Keeps the cursor in the text while you pick.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => state.pick(s.id, "paren")}
                className="flex min-w-0 flex-1 flex-col px-2.5 py-1.5 text-left"
              >
                <span className="truncate text-sm">{preview(s, "paren")}</span>
                <span className="truncate text-xs text-muted">{s.title || "Untitled"}</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => state.pick(s.id, "narr")}
                aria-label={`Cite as ${preview(s, "narr")}`}
                title={preview(s, "narr")}
                className="my-1 mr-1 shrink-0 self-center rounded-md border border-line px-1.5 py-1 text-xs text-muted hover:bg-paper"
              >
                Narrative
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="px-2.5 pb-0.5 pt-1.5 text-xs text-muted">Enter: (Author, year) · Shift+Enter: Author (year)</p>
    </div>
  );
}
