"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { LIMITS, PROMPT, formatDay, dayKeyOf, daysBetween } from "@/lib/capsule/capsule";
import { removeFromArchive, saveReflection } from "@/lib/capsule/capsuleStore";
import { useCapsules } from "@/hooks/useCapsules";
import { lines } from "@/lib/history/history";
import { cn } from "@/lib/utils";

interface Props {
  /** The capsule to show; it must already be opened. */
  capsuleId: string;
  /** True when the first time (the opening), false when it is read again from the archive. */
  justOpened: boolean;
  /** Whether the original note still exists, so it can be opened from here. */
  hasNote: boolean;
  onGoToNote: () => void;
  onCopyAsNote: (name: string, html: string) => void;
  onClose: () => void;
}

/** "3 years ago", "5 months ago", "12 days ago". */
function agoText(sealedAt: number, now: Date): string {
  const days = Math.max(0, daysBetween(dayKeyOf(new Date(sealedAt)), dayKeyOf(now)));
  if (days >= 730) return `${Math.floor(days / 365)} years ago`;
  if (days >= 365) return "a year ago";
  if (days >= 60) return `${Math.floor(days / 30)} months ago`;
  if (days >= 14) return `${Math.floor(days / 7)} weeks ago`;
  if (days === 0) return "earlier today";
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * The capsule once it is open: your message first, then the note as it was, then a quiet question
 * for the person you are now. Your answer is kept apart from the snapshot, which never changes.
 */
export function CapsuleView({ capsuleId, justOpened, hasNote, onGoToNote, onCopyAsNote, onClose }: Props) {
  const { capsules } = useCapsules();
  const capsule = capsules.items[capsuleId];
  const [draft, setDraft] = useState(() => capsule?.reflection?.text ?? "");
  const [savedText, setSavedText] = useState(() => capsule?.reflection?.text ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [shown, setShown] = useState(!justOpened);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeFn = useRef(onClose);
  closeFn.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
    const t = window.setTimeout(() => setShown(true), 60);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeFn.current(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", onKey); };
  }, []);

  // Gone (removed here or on another device): nothing left to show.
  useEffect(() => { if (!capsule || capsule.gone) onClose(); }, [capsule, onClose]);
  if (!capsule || capsule.gone) return null;

  const paragraphs = lines(capsule.html);
  const dirty = draft.trim() !== savedText.trim();
  const save = () => { saveReflection(capsule.id, draft); setSavedText(draft.trim()); };
  const close = () => { if (dirty && draft.trim()) save(); onClose(); };
  const fade = "motion-safe:transition-all motion-safe:duration-700";

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center sm:p-6">
      <div className="absolute inset-0 bg-black/50" onClick={close} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={capsule.title} className="relative flex w-full max-w-2xl flex-col overflow-hidden border-line bg-paper shadow-xl sm:rounded-2xl sm:border">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.08em] text-muted">Time capsule · opened</p>
          <button ref={closeRef} type="button" onClick={close} aria-label="Close" className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className={cn("min-h-0 flex-1 space-y-8 overflow-y-auto px-6 py-8", fade, shown ? "opacity-100" : "opacity-0")}>
          <header className="space-y-1 text-center">
            <h2 className="font-serif text-3xl font-semibold tracking-tight">{capsule.title}</h2>
            <p className="text-sm text-muted">
              {justOpened ? `You sealed this ${agoText(capsule.sealedAt, new Date())}, on ${formatDay(dayKeyOf(new Date(capsule.sealedAt)))}.` : `Sealed on ${formatDay(dayKeyOf(new Date(capsule.sealedAt)))}, opened on ${capsule.openedAt ? formatDay(dayKeyOf(new Date(capsule.openedAt))) : formatDay(capsule.openOn)}.`}
            </p>
          </header>

          {capsule.message && (
            <section aria-label="Your message" className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">A message from you, then</h3>
              <p className="whitespace-pre-wrap rounded-xl border border-line bg-raised px-5 py-4 font-serif text-lg leading-relaxed">{capsule.message}</p>
            </section>
          )}

          <section aria-label="The note as it was" className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {capsule.noteName ? `“${capsule.noteName}” as you left it` : "The note as you left it"}
            </h3>
            <div className="space-y-3 font-serif text-base leading-relaxed">
              {paragraphs.length ? paragraphs.map((t, i) => <p key={i} className="whitespace-pre-wrap">{t}</p>) : <p className="text-muted">This note held pictures only. Save a copy as a note to see them.</p>}
            </div>
          </section>

          <section aria-label="Your reply" className="space-y-2 border-t border-line pt-6">
            <label htmlFor="cap-reflect" className="block font-serif text-xl font-semibold">{PROMPT}</label>
            <p className="text-sm text-muted">Your answer is kept apart from the sealed copy, so you can always see both.</p>
            <textarea
              id="cap-reflect"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => { if (dirty) save(); }}
              maxLength={LIMITS.reflection}
              rows={6}
              placeholder="Write whatever comes to mind. You can come back to it."
              className="w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 font-serif text-base leading-relaxed outline-none focus-visible:border-accent"
            />
            <p className="text-xs text-muted" aria-live="polite">
              {dirty ? "Not saved yet." : savedText ? `Saved${capsule.reflection ? ` on ${formatDay(dayKeyOf(new Date(capsule.reflection.t)))}` : ""}.` : ""}
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          {confirmRemove ? (
            <>
              <p className="min-w-0 flex-1 text-sm">Remove this capsule from the archive for good? Your note stays as it is.</p>
              <button type="button" onClick={() => setConfirmRemove(false)} className="h-9 rounded-lg px-3 text-sm hover:bg-hover">Keep it</button>
              <button type="button" onClick={() => { removeFromArchive(capsule.id); onClose(); }} className="h-9 rounded-lg bg-danger px-3 text-sm font-medium text-on-danger hover:opacity-90">Remove</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => onCopyAsNote(`${capsule.noteName || "Untitled"} (sealed copy)`, capsule.html)} className="h-9 rounded-lg border border-line px-3 text-sm hover:bg-hover">Save a copy as a note</button>
              <button type="button" onClick={() => setConfirmRemove(true)} className="h-9 rounded-lg px-3 text-sm text-muted hover:bg-hover hover:text-ink">Remove from archive</button>
              <span className="flex-1" />
              {hasNote && <button type="button" onClick={() => { if (dirty && draft.trim()) save(); onGoToNote(); }} className="h-9 rounded-lg border border-line px-3 text-sm hover:bg-hover">Go to the note</button>}
              <button type="button" onClick={close} className="h-9 rounded-lg bg-accent px-4 text-sm font-medium text-paper hover:opacity-90">Done</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
