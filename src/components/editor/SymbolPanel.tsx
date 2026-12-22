"use client";
import { useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";
import { SYMBOL_GROUPS, cleanRecent, nameOf, pushRecent, searchSymbols, type Symbol1 } from "@/lib/editor/symbols";
import { cn } from "@/lib/utils";

const RECENT_KEY = "noenotes-symbols-recent";

function readRecent(): string[] {
  try { return cleanRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")); } catch { return []; }
}
function writeRecent(list: string[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

interface Props {
  editor: Editor;
  onClose: () => void;
}

/** The symbol picker: tabs, a search box, and a grid. It stays open so several symbols can be put in a row. */
export function SymbolPanel({ editor, onClose }: Props) {
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [tab, setTab] = useState<string>(() => (readRecent().length ? "recent" : "math"));
  const [query, setQuery] = useState("");
  const [hover, setHover] = useState<Symbol1 | null>(null);

  const searching = query.trim().length > 0;
  const shown = useMemo<Symbol1[]>(() => {
    if (searching) return searchSymbols(query);
    if (tab === "recent") return recent.map((c) => ({ c, n: nameOf(c) }));
    return SYMBOL_GROUPS.find((g) => g.id === tab)?.items ?? [];
  }, [searching, query, tab, recent]);

  const put = (s: Symbol1) => {
    // A text item (not an HTML string), so "<" and "&" go in exactly as they are.
    editor.chain().focus().insertContent({ type: "text", text: s.c }).run();
    const next = pushRecent(recent, s.c);
    setRecent(next);
    writeRecent(next);
  };

  const tabs = [...(recent.length ? [{ id: "recent", label: "Recent" }] : []), ...SYMBOL_GROUPS.map((g) => ({ id: g.id, label: g.label }))];

  return (
    <div className="space-y-2" onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== "INPUT") e.preventDefault(); }}>
      <div className="flex items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }}
          placeholder="Search: euro, degree, alpha…"
          aria-label="Search symbols"
          className="h-9 min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-2.5 text-sm outline-none placeholder:text-muted focus-visible:border-accent"
        />
        <button type="button" onClick={onClose} className="h-9 shrink-0 rounded-md px-3 text-sm text-muted transition-colors hover:bg-hover">Close</button>
      </div>
      {!searching && (
        <div role="tablist" aria-label="Kinds of symbols" className="flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("h-8 shrink-0 rounded-md px-2.5 text-sm transition-colors hover:bg-hover", tab === t.id && "bg-accent-soft text-accent")}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="px-1 py-3 text-sm text-muted">{searching ? "No symbol with that name." : "Symbols you use will show up here."}</p>
      ) : (
        <div role="list" className="grid max-h-44 grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-0.5 overflow-y-auto">
          {shown.map((s) => (
            <button
              key={s.c}
              type="button"
              role="listitem"
              title={s.n}
              aria-label={s.n || s.c}
              onMouseEnter={() => setHover(s)}
              onFocus={() => setHover(s)}
              onClick={() => { setHover(s); put(s); }}
              className="flex h-10 items-center justify-center rounded-md text-lg transition-colors hover:bg-hover"
            >
              {s.c}
            </button>
          ))}
        </div>
      )}
      <p className="h-4 truncate px-1 text-xs capitalize text-muted" aria-live="polite">{hover ? `${hover.c}  ${hover.n}` : "Tap a symbol to put it in your note."}</p>
    </div>
  );
}
