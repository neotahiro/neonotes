"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Pin, RotateCcw, Trash2, X } from "lucide-react";
import { compare, lines, REASON_LABEL, whenLabel, type Snapshot } from "@/lib/history/history";
import { getHistory } from "@/lib/history/store";
import { cn } from "@/lib/utils";

interface Props {
  noteId: string;
  /** The note's paragraphs as they are right now, to compare an old version with. */
  currentLines: () => string[];
  /** Saves the note now as a named version. */
  onSaveNow: (name: string) => Promise<unknown>;
  /** Replaces the note with this version. */
  onRestore: (snap: Snapshot) => void;
}

/** Version history: earlier versions of this note, kept on this device. Preview one and go back to it. */
export function HistoryTab({ noteId, currentLines, onSaveNow, onRestore }: Props) {
  const [list, setList] = useState<Snapshot[] | null>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState<Snapshot | null>(null);
  const now = Date.now();

  const load = useCallback(() => { void getHistory().list(noteId).then(setList); }, [noteId]);
  useEffect(() => { load(); return getHistory().subscribe(load); }, [load]);

  const save = async () => {
    await onSaveNow(name);
    setName("");
    setMessage("Version saved.");
  };

  return (
    <div className="space-y-4 pt-1">
      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Save a version now</p>
        <input
          value={name}
          onChange={(e) => { setName(e.target.value); setMessage(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }}
          aria-label="Name for this version (optional)"
          placeholder="Name it (optional), e.g. First draft"
          maxLength={80}
          className="h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm"
        />
        <button type="button" onClick={() => void save()} className="h-9 w-full rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90">
          Save this version
        </button>
        {message && <p role="status" className="text-xs text-muted">{message}</p>}
        <p className="text-xs text-muted">Versions are also saved on their own while you write. Named and pinned ones are never removed. History stays on this device.</p>
      </section>

      <section>
        <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Earlier versions</p>
        {list === null ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">No earlier versions yet. They appear as you write.</p>
        ) : (
          <ul className="space-y-1">
            {list.map((s) => (
              <li key={s.id} className="flex items-center gap-1 rounded-lg hover:bg-hover">
                <button type="button" onClick={() => setOpen(s)} className="min-w-0 flex-1 px-2.5 py-2 text-left">
                  <span className="block truncate text-sm font-medium">{s.name || whenLabel(s.t, now)}</span>
                  <span className="block truncate text-xs text-muted">
                    {s.name ? `${whenLabel(s.t, now)} · ` : ""}{s.words} word{s.words === 1 ? "" : "s"} · {REASON_LABEL[s.reason]}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={s.keep ? "Unpin this version" : "Pin this version so it is never removed"}
                  aria-pressed={!!s.keep}
                  onClick={() => void getHistory().setKeep(s.id, !s.keep)}
                  className={cn("rounded-md p-1.5 hover:bg-hover", s.keep ? "text-accent" : "text-muted hover:text-ink")}
                >
                  <Pin className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open && (
        <Preview
          snap={open}
          now={now}
          currentLines={currentLines}
          onClose={() => setOpen(null)}
          onRestore={() => { onRestore(open); setOpen(null); setMessage("Restored. The text from before is kept in the list as “Before a restore”."); }}
          onDelete={() => { void getHistory().remove(open.id); setOpen(null); }}
        />
      )}
    </div>
  );
}

function Preview({ snap, now, currentLines, onClose, onRestore, onDelete }: { snap: Snapshot; now: number; currentLines: () => string[]; onClose: () => void; onRestore: () => void; onDelete: () => void }) {
  const old = useMemo(() => lines(snap.html), [snap]);
  const cmp = useMemo(() => compare(old, currentLines()), [old, currentLines]);
  const changed = cmp.differs.filter(Boolean).length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-center sm:p-4 sm:pt-[6vh]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Earlier version" className="relative flex h-dvh w-full max-w-2xl flex-col bg-paper shadow-xl sm:h-auto sm:max-h-[86dvh] sm:rounded-xl sm:border sm:border-line">
        <header className="flex items-start gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-serif text-lg">{snap.name || whenLabel(snap.t, now)}</h2>
            <p className="text-xs text-muted">
              {snap.name ? `${whenLabel(snap.t, now)} · ` : ""}{snap.words} word{snap.words === 1 ? "" : "s"}.{" "}
              {changed === 0 && cmp.onlyNow === 0 ? "Same text as the note now." : `Compared with the note now: ${changed} paragraph${changed === 1 ? "" : "s"} here differ${changed === 1 ? "s" : ""}, ${cmp.onlyNow} in the note ${cmp.onlyNow === 1 ? "is" : "are"} not here.`}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 font-serif text-[15px] leading-relaxed">
          {old.length === 0 && <p className="text-sm text-muted">This version has no text (only pictures).</p>}
          {old.map((l, i) => (
            <p key={i} className={cn("whitespace-pre-wrap rounded px-1", cmp.differs[i] && "bg-accent-soft")}>{l}</p>
          ))}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          <p className="mr-auto text-xs text-muted">Highlighted paragraphs are not in the note now. Pictures and formatting are not shown here, but come back with a restore.</p>
          <button type="button" onClick={onDelete} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted hover:bg-hover hover:text-ink">
            <Trash2 className="h-4 w-4" strokeWidth={1.75} /> Delete
          </button>
          <button type="button" onClick={onRestore} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90">
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Restore this version
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
