"use client";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Pin, Search, X } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { folderOptions } from "@/lib/tree";
import { NO_FILTERS, buildRecords, searchNotes, tagsOf, type MatchPlace, type Modified, type SearchFilters, type SearchRecord } from "@/lib/search/search";
import { usePrefs } from "@/hooks/usePrefs";
import { addSearch, isPlainSearch, liveSearches, removeSearch } from "@/lib/prefs/prefs";
import { cn, uid } from "@/lib/utils";

interface Props {
  open: boolean;
  nodes: WorkspaceNode[];
  onClose: () => void;
  onOpenNote: (id: string) => void;
}

const MODIFIED: { id: Modified; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "day", label: "Last 24 hours" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "Last 30 days" },
  { id: "year", label: "Last year" },
];

const PLACE_LABEL: Partial<Record<MatchPlace, string>> = { tag: "Tag", folder: "Folder", comment: "Comment", picture: "Picture" };
const select = "h-8 min-w-0 max-w-full rounded-md border border-line bg-paper px-2 text-xs text-ink";

function Highlighted({ text, marks }: { text: string; marks: [number, number][] }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  marks.forEach(([a, b], i) => {
    if (a > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, a)}</Fragment>);
    parts.push(<mark key={`m${i}`} className="rounded-sm bg-accent-soft px-0.5 text-ink">{text.slice(a, b)}</mark>);
    at = b;
  });
  if (at < text.length) parts.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}

/** Search across every note: titles, text, tags, folder names, comments and picture captions. Opens with Ctrl+Shift+F. */
export function SearchPalette({ open, nodes, onClose, onOpenNote }: Props) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const cache = useRef(new Map<string, { key: string; record: SearchRecord }>());
  const deferred = useDeferredValue(query);
  const { prefs, update } = usePrefs();
  const saved = useMemo(() => liveSearches(prefs), [prefs]);
  const [naming, setNaming] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActive(0);
      // Wait a tick so the field exists before it takes focus.
      const t = setTimeout(() => input.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  const records = useMemo(() => (open ? buildRecords(nodes, cache.current) : []), [open, nodes]);
  const folders = useMemo(() => (open ? folderOptions(nodes) : []), [open, nodes]);
  const tags = useMemo(() => tagsOf(records), [records]);
  const filtering = filters.folderId !== null || filters.tag !== null || filters.modified !== "any" || filters.pinnedOnly;
  const typed = deferred.trim().length > 0;
  const hits = useMemo(() => {
    if (!open) return [];
    const all = searchNotes(records, nodes, deferred, filters);
    return typed || filtering ? all : all.slice(0, 8);
  }, [open, records, nodes, deferred, filters, typed, filtering]);

  useEffect(() => setActive(0), [deferred, filters]);
  useEffect(() => { if (!open) setNaming(null); }, [open]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, hits]);

  if (!open) return null;

  const pick = (id: string) => {
    onOpenNote(id);
    onClose();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); setActive((i) => (i + 1) % hits.length); }
    else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); setActive((i) => (i - 1 + hits.length) % hits.length); }
    else if (e.key === "Enter" && hits[active] && (e.target as HTMLElement).tagName !== "SELECT") { e.preventDefault(); pick(hits[active].record.id); }
  };
  const set = (patch: Partial<SearchFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const canSave = !isPlainSearch(query, filters);
  const saveSearch = () => {
    if (naming === null) return;
    const id = uid();
    update((p) => addSearch(p, id, naming, query, filters, Date.now()));
    setNaming(null);
    input.current?.focus();
  };
  const applySaved = (s: { query: string; filters: SearchFilters }) => {
    setQuery(s.query);
    setFilters(s.filters);
    input.current?.focus();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center sm:p-4 sm:pt-[8vh]" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search all notes"
        className="relative flex h-dvh w-full max-w-2xl flex-col bg-paper shadow-xl sm:h-auto sm:max-h-[80dvh] sm:rounded-xl sm:border sm:border-line"
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all notes"
            aria-label="Search all notes"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          {query && (
            <button type="button" aria-label="Clear" onClick={() => { setQuery(""); input.current?.focus(); }} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink">
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1.5 text-sm text-muted hover:bg-hover hover:text-ink sm:hidden">
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <select aria-label="Folder" value={filters.folderId ?? ""} onChange={(e) => set({ folderId: e.target.value || null })} className={select}>
            <option value="">All folders</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>{`${"  ".repeat(f.depth)}${f.name || "Untitled"}`}</option>
            ))}
          </select>
          <select aria-label="Tag" value={filters.tag ?? ""} onChange={(e) => set({ tag: e.target.value || null })} className={select}>
            <option value="">Any tag</option>
            {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
          <select aria-label="Last changed" value={filters.modified} onChange={(e) => set({ modified: e.target.value as Modified })} className={select}>
            {MODIFIED.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <button
            type="button"
            aria-pressed={filters.pinnedOnly}
            onClick={() => set({ pinnedOnly: !filters.pinnedOnly })}
            className={cn("inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs", filters.pinnedOnly ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-hover hover:text-ink")}
          >
            <Pin className="h-3.5 w-3.5" strokeWidth={1.75} /> Pinned
          </button>
          {filtering && (
            <button type="button" onClick={() => setFilters(NO_FILTERS)} className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline">
              Clear filters
            </button>
          )}
          {canSave && naming === null && (
            <button
              type="button"
              onClick={() => setNaming(query.trim().slice(0, 40))}
              className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-line px-2 text-xs text-muted hover:bg-hover hover:text-ink"
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} /> Save search
            </button>
          )}
        </div>
        {naming !== null && (
          <form
            className="flex items-center gap-2 border-b border-line px-3 py-2"
            onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); saveSearch(); }}
            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setNaming(null); } else if (e.key === "Enter") e.stopPropagation(); }}
          >
            <input
              autoFocus
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              maxLength={80}
              placeholder="Name this search"
              aria-label="Name for this saved search"
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-paper px-2 text-sm"
            />
            <button type="submit" className="h-8 rounded-md bg-accent px-3 text-xs text-paper">Save</button>
            <button type="button" onClick={() => setNaming(null)} className="h-8 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-ink">Cancel</button>
          </form>
        )}

        <p className="px-4 pt-2 text-xs text-muted" aria-live="polite">
          {typed || filtering ? `${hits.length}${hits.length >= 60 ? "+" : ""} note${hits.length === 1 ? "" : "s"} found` : "Recent notes. Type to search titles, text, tags, folders and comments."}
        </p>

        {saved.length > 0 && !typed && !filtering && (
          <div className="border-b border-line px-3 pb-2 pt-1">
            <h3 className="pb-1 text-xs font-medium uppercase tracking-wide text-muted">Saved searches</h3>
            <ul className="flex flex-wrap gap-1.5">
              {saved.map((s) => (
                <li key={s.id} className="inline-flex items-center rounded-full border border-line bg-raised text-sm">
                  <button type="button" onClick={() => applySaved(s)} className="inline-flex items-center gap-1 rounded-l-full py-1 pl-2.5 pr-1.5 hover:bg-hover" title={s.query || "Filters only"}>
                    <Bookmark className="h-3 w-3 text-muted" strokeWidth={1.75} aria-hidden />
                    <span className="max-w-[12rem] truncate">{s.name}</span>
                  </button>
                  <button type="button" aria-label={`Remove saved search ${s.name}`} onClick={() => update((p) => removeSearch(p, s.id, Date.now()))} className="rounded-r-full py-1 pl-1 pr-2 text-muted hover:bg-hover hover:text-ink">
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ul ref={list} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
          {hits.map((h, i) => {
            const extra = h.places.filter((p) => PLACE_LABEL[p]);
            return (
              <li key={h.record.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onClick={() => pick(h.record.id)}
                  onMouseMove={() => active !== i && setActive(i)}
                  className={cn("block w-full rounded-lg px-3 py-2.5 text-left", i === active ? "bg-hover" : "")}
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">
                      <Highlighted text={h.record.title} marks={markTitle(h.record.title, deferred)} />
                    </span>
                    {h.record.pinned && <Pin className="h-3 w-3 shrink-0 self-center text-muted" strokeWidth={1.75} aria-label="Pinned" />}
                    {extra.map((p) => (
                      <span key={p} className="shrink-0 rounded bg-accent-soft px-1.5 py-px text-[11px] text-accent">{PLACE_LABEL[p]}</span>
                    ))}
                  </span>
                  {h.record.path && <span className="block truncate text-xs text-muted">{h.record.path}</span>}
                  {h.snippet.text && (
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                      <Highlighted text={h.snippet.text} marks={h.snippet.marks} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
          {!hits.length && (typed || filtering) && <li className="px-3 py-6 text-center text-sm text-muted">Nothing found. Try fewer words, or clear the filters.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Where the typed words sit in a title, for highlighting. */
function markTitle(title: string, query: string): [number, number][] {
  const lower = title.toLocaleLowerCase();
  if (lower.length !== title.length) return [];
  const out: [number, number][] = [];
  for (const m of query.toLocaleLowerCase().matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = (m[1] ?? m[2]).trim();
    if (!t) continue;
    for (let i = lower.indexOf(t); i !== -1; i = lower.indexOf(t, i + t.length)) out.push([i, i + t.length]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const m of out) {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  }
  return merged;
}
