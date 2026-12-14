"use client";
import { Lock } from "lucide-react";
import { canOpen, countdownText, dayKeyOf, daysLeft, formatDay, type Capsule } from "@/lib/capsule/capsule";

interface Props {
  capsule: Capsule;
  todayKey: string;
  /** Opens the capsule. Only offered once its day has come. */
  onOpen: () => void;
}

/** What you see instead of a sealed note. Nothing of the note’s name or text is shown. */
export function CapsuleLock({ capsule, todayKey, onOpen }: Props) {
  const ready = canOpen(capsule, todayKey);
  const n = daysLeft(capsule, todayKey);
  return (
    <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12">
      <div className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-raised text-accent">
          <Lock className="h-7 w-7" strokeWidth={1.5} aria-hidden />
        </span>
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">{capsule.title}</h1>
          <p className="text-sm text-muted">Sealed on {formatDay(dayKeyOf(new Date(capsule.sealedAt)))}</p>
        </div>
        {capsule.description && <p className="font-serif text-lg italic text-muted">“{capsule.description}”</p>}
        <div className="w-full rounded-xl border border-line bg-raised px-4 py-4">
          {ready ? (
            <>
              <p className="font-serif text-xl font-semibold">Its day has come.</p>
              <p className="mt-1 text-sm text-muted">Opens on {formatDay(capsule.openOn)}. Open it whenever you are ready, in a place that suits it.</p>
              <button type="button" onClick={onOpen} className="mt-4 inline-flex h-10 items-center rounded-lg bg-accent px-5 text-sm font-medium text-paper transition-opacity hover:opacity-90">
                Open the capsule
              </button>
            </>
          ) : (
            <>
              <p className="font-serif text-xl font-semibold">Opens on {formatDay(capsule.openOn)}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{n} <span className="text-base font-normal text-muted">day{n === 1 ? "" : "s"} to go</span></p>
              <p className="text-xs text-muted">{countdownText(capsule, todayKey)}</p>
            </>
          )}
        </div>
        <p className="text-sm text-muted">This note is waiting for your future self.</p>
      </div>
    </main>
  );
}
