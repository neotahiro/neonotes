"use client";
import { useEffect, useMemo, useRef } from "react";
import { FileText, LayoutTemplate } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { BUILTIN_TEMPLATES, TEMPLATE_FOLDER_NAME, userTemplates, type BuiltinTemplate } from "@/lib/templates/templates";

interface Props {
  open: boolean;
  nodes: WorkspaceNode[];
  /** Where the new note will go, for the heading. Null is the top level. */
  folderName: string | null;
  onClose: () => void;
  onBuiltin: (t: BuiltinTemplate) => void;
  onMine: (n: WorkspaceNode) => void;
}

const row = "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-hover";

/** Pick a template to start a new note from. */
export function TemplatePicker({ open, nodes, folderName, onClose, onBuiltin, onMine }: Props) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const mine = useMemo(() => (open ? userTemplates(nodes) : []), [open, nodes]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="tpl-title" className="relative flex max-h-[85dvh] w-full max-w-md flex-col rounded-xl border border-line bg-paper p-5 shadow-xl">
        <h2 id="tpl-title" className="font-serif text-lg font-semibold">New note from a template</h2>
        <p className="mt-1 text-sm text-muted">{folderName ? `It will be made in “${folderName}”.` : "Choose where to start."}</p>
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <ul>
            {BUILTIN_TEMPLATES.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => onBuiltin(t)} className={row}>
                  <LayoutTemplate className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{t.name}</span>
                    <span className="block text-xs text-muted">{t.description}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <h3 className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">My templates</h3>
          {mine.length ? (
            <ul>
              {mine.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => onMine(n)} className={row}>
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                    <span className="min-w-0 truncate text-sm font-medium">{n.name || "Untitled"}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 text-xs text-muted">
              None yet. Open any note, choose Templates in the side panel and save it as a template. Your templates live in a folder called “{TEMPLATE_FOLDER_NAME}”, where you can edit or delete them like any note.
            </p>
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-md px-3.5 py-2 text-sm transition-colors hover:bg-hover">Cancel</button>
        </div>
      </div>
    </div>
  );
}
