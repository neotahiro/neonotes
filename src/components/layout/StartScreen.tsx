"use client";
import { CalendarDays, FilePlus, FileText, LayoutTemplate } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { recentNotes, timeAgo } from "@/lib/recent";

interface StartScreenProps {
  nodes: WorkspaceNode[];
  onOpen: (node: WorkspaceNode) => void;
  onNew: () => void;
  onTemplates?: () => void;
  onProgress?: () => void;
}

/** Shown when no note is open: a way to begin, and the notes you were last working on. */
export function StartScreen({ nodes, onOpen, onNew, onTemplates, onProgress }: StartScreenProps) {
  const recent = recentNotes(nodes);
  const now = Date.now();
  const folderOf = (n: WorkspaceNode) => nodes.find((p) => p.id === n.parentId)?.name;

  return (
    <main className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-12">
      <div className="my-auto flex w-full max-w-md flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">{recent.length ? "Welcome back" : "Start writing"}</h1>
          <p className="text-sm text-muted">
            {recent.length ? "Pick up where you left off, or begin something new." : "Create your first note. Everything is saved as you write."}
          </p>
          <button
            type="button"
            onClick={onNew}
            className="mt-1 inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-paper transition-opacity hover:opacity-90"
          >
            <FilePlus className="h-4 w-4" strokeWidth={1.75} /> New note
          </button>
          {onTemplates && (
            <button type="button" onClick={onTemplates} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-hover hover:text-ink">
              <LayoutTemplate className="h-4 w-4" strokeWidth={1.75} /> From a template
            </button>
          )}
          {onProgress && (
            <button type="button" onClick={onProgress} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-hover hover:text-ink">
              <CalendarDays className="h-4 w-4" strokeWidth={1.75} /> Writing progress
            </button>
          )}
        </div>

        {recent.length > 0 && (
          <section aria-label="Recent notes">
            <h2 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Recent</h2>
            <ul className="flex flex-col gap-0.5">
              {recent.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(n)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-hover"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{n.name || "Untitled"}</span>
                      {folderOf(n) && <span className="block truncate text-xs text-muted">{folderOf(n)}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-muted">{timeAgo(n.updatedAt, now)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
