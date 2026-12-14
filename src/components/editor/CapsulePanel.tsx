"use client";
import { useMemo, useState } from "react";
import { Hourglass, Lock } from "lucide-react";
import { DEFAULT_TITLE, LIMITS, PRESETS, countdownText, dayKeyOf, daysBetween, formatDay, isFutureDay, presetDay, type Capsule, type PresetId } from "@/lib/capsule/capsule";
import { sealNote } from "@/lib/capsule/capsuleStore";
import { bodyOf } from "@/lib/history/history";
import { cn } from "@/lib/utils";

interface Props {
  noteKey: string;
  noteName: string;
  /** The note's text at this moment. */
  getContent: () => string;
}

const REASONS = {
  already: "This note already has a time capsule.",
  date: "Pick a day after today.",
  empty: "There is nothing to seal yet. Write something first.",
  toolarge: "This note is too long to seal (the limit is about 1 MB of text and formatting).",
  full: "You have reached the limit of capsules. Remove some from the archive first.",
  storage: "Couldn’t keep the capsule safely on this device or in Google Drive. The note was not sealed. Check your connection and try again.",
} as const;

const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus-visible:border-accent";

/** Time capsule: seal this note until a day you choose. Sealing is final, so there is a clear summary and warning first. */
export function CapsuleTab({ noteKey, noteName, getContent }: Props) {
  const [preset, setPreset] = useState<PresetId | "custom">("year");
  const [custom, setCustom] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const today = new Date();
  const todayKey = dayKeyOf(today);
  const tomorrow = dayKeyOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const openOn = preset === "custom" ? custom : presetDay(preset, today);
  const valid = isFutureDay(openOn, todayKey);
  const away = valid ? daysBetween(todayKey, openOn) : 0;
  const preview = useMemo(() => ({ openOn } as Capsule), [openOn]);

  const confirm = async () => {
    setBusy(true);
    setError("");
    const result = await sealNote({ noteKey, noteName, html: bodyOf(getContent()), title, description, message, openOn });
    setBusy(false);
    if (!result.ok) { setError(REASONS[result.reason]); setReview(false); setUnderstood(false); }
    // On success the note locks and this panel goes away with the editor.
  };

  if (review) {
    return (
      <div className="space-y-4 pt-1">
        <section className="space-y-2 rounded-xl border border-line bg-raised p-3.5">
          <p className="flex items-center gap-2 font-serif text-lg font-semibold"><Lock className="h-4 w-4 text-accent" strokeWidth={1.75} aria-hidden /> {title.trim() || DEFAULT_TITLE}</p>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted">Note</dt><dd className="text-right">“{noteName || "Untitled"}” (its name is hidden until it opens)</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Opens on</dt><dd className="text-right font-medium">{formatDay(openOn)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">That is</dt><dd className="text-right">{away} day{away === 1 ? "" : "s"} from today ({countdownText(preview, todayKey)})</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Message</dt><dd className="text-right">{message.trim() ? "Yes, shown when it opens" : "None"}</dd></div>
            {description.trim() && <div className="flex justify-between gap-3"><dt className="text-muted">Teaser</dt><dd className="text-right">{description.trim()}</dd></div>}
          </dl>
        </section>

        <div role="alert" className="space-y-1 rounded-xl border p-3.5 text-sm" style={{ borderColor: "color-mix(in srgb, var(--danger) 45%, var(--paper))", background: "color-mix(in srgb, var(--danger) 8%, var(--paper))" }}>
          <p className="font-medium">Sealing is final.</p>
          <p>Until {formatDay(openOn)} you won’t be able to read, edit, move or delete this note, and it can’t be opened early. A copy of it as it is right now is kept inside the capsule.</p>
        </div>

        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
          <span>I understand that this note will be locked until {formatDay(openOn)}.</span>
        </label>

        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => { setReview(false); setUnderstood(false); }} className="h-9 flex-1 rounded-lg border border-line text-sm hover:bg-hover disabled:opacity-50">Back</button>
          <button type="button" disabled={!understood || busy} onClick={() => void confirm()} className="h-9 flex-[2] rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40">
            {busy ? "Sealing…" : "Seal this note"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-1">
      <p className="flex items-start gap-2 text-sm text-muted">
        <Hourglass className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
        Seal this note until a day in the future. It stays locked, and a copy of it as it is now is kept for you to read when the day comes.
      </p>
      {error && <p role="alert" className="rounded-lg border border-line bg-raised px-3 py-2 text-sm">{error}</p>}

      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Open it in</p>
        <div role="group" aria-label="When it opens" className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={preset === p.id} onClick={() => setPreset(p.id)} className={cn("h-8 rounded-full border px-3 text-sm", preset === p.id ? "border-accent bg-accent-soft font-medium text-accent" : "border-line hover:bg-hover")}>
              {p.label}
            </button>
          ))}
          <button type="button" aria-pressed={preset === "custom"} onClick={() => setPreset("custom")} className={cn("h-8 rounded-full border px-3 text-sm", preset === "custom" ? "border-accent bg-accent-soft font-medium text-accent" : "border-line hover:bg-hover")}>
            Custom date
          </button>
        </div>
        {preset === "custom" && (
          <input type="date" value={custom} min={tomorrow} onChange={(e) => setCustom(e.target.value)} aria-label="Opening date" className={field} />
        )}
        <p className="text-sm">
          {valid ? <>Opens on <span className="font-medium">{formatDay(openOn)}</span> ({away} day{away === 1 ? "" : "s"} away).</> : <span className="text-muted">Choose a day after today.</span>}
        </p>
      </section>

      <section className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted" htmlFor="cap-title">Title (optional)</label>
        <input id="cap-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} placeholder={DEFAULT_TITLE} className={field} />
        <p className="text-xs text-muted">This is what shows in the sidebar while it is sealed, instead of the note’s name.</p>
      </section>

      <section className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted" htmlFor="cap-desc">Teaser (optional)</label>
        <input id="cap-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={LIMITS.description} placeholder="A hint you will see on the lock screen" className={field} />
      </section>

      <section className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wide text-muted" htmlFor="cap-msg">Message to your future self (optional)</label>
        <textarea id="cap-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={LIMITS.message} rows={4} placeholder="Hidden until the capsule opens, then shown first." className={cn(field, "resize-y")} />
      </section>

      <button type="button" disabled={!valid} onClick={() => { setError(""); setReview(true); }} className="h-9 w-full rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40">
        Review
      </button>
    </div>
  );
}
