"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronsUpDown, LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions";
import { clearOfflinePages } from "@/lib/offline";
import { isLiveSync, setLiveSync } from "@/lib/sync/live";
import type { UserInfo, WorkspaceNode } from "@/lib/types";
import { ThemePicker } from "./ThemePicker";
import { BackupItem } from "./BackupItem";
import { RestoreItem } from "./RestoreItem";
import { cn } from "@/lib/utils";
import { useOnThisDaySwitch } from "@/hooks/useOnThisDay";

type DriveState = "idle" | "checking" | "connected" | "reauth" | "error";

const driveText: Record<DriveState, string> = {
  idle: "",
  checking: "Checking Google Drive…",
  connected: "Google Drive connected",
  reauth: "Drive not connected. Sign out and sign in again.",
  error: "Couldn’t reach Google Drive. Try again later.",
};

export function ProfileMenu({ user, nodes, onImport }: { user: UserInfo; nodes: WorkspaceNode[]; onImport: (nodes: WorkspaceNode[]) => void }) {
  const [open, setOpen] = useState(false);
  const [drive, setDrive] = useState<DriveState>("idle");
  const box = useRef<HTMLDivElement>(null);
  const [onThisDay, setOnThisDay] = useOnThisDaySwitch();
  const [live, setLive] = useState(true);
  useEffect(() => setLive(isLiveSync()), [open]);

  // Close the menu when the person clicks or taps anywhere else, or presses Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // Check the Drive connection each time the menu opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDrive("checking");
    fetch("/api/drive/status", { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) return setDrive("connected");
        const body = (await res.json().catch(() => ({}))) as { reason?: string };
        setDrive(body.reason === "reauth" || body.reason === "signed-out" ? "reauth" : "error");
      })
      .catch(() => !cancelled && setDrive("error"));
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <div ref={box} className="relative border-t border-line p-2">
      {open && (
        <div className="absolute bottom-full left-2 right-2 mb-1 max-h-[75dvh] overflow-y-auto rounded-lg border border-line bg-paper p-1 shadow-lg">
          <p
            role="status"
            className={cn(
              "px-2 py-1.5 text-xs",
              drive === "connected" ? "text-accent" : drive === "reauth" || drive === "error" ? "text-danger" : "text-muted",
            )}
          >
            {driveText[drive]}
          </p>
          <ThemePicker />
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-hover">
            <span>
              <span className="block">Live sync</span>
              <span className="block text-xs text-muted">Check for changes from other devices</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={live}
              onChange={(e) => { setLive(e.target.checked); setLiveSync(e.target.checked); }}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-hover">
            <span>
              <span className="block">On this day</span>
              <span className="block text-xs text-muted">Show notes you wrote on this date in past years</span>
            </span>
            <input type="checkbox" role="switch" checked={onThisDay} onChange={(e) => setOnThisDay(e.target.checked)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
          </label>
          <BackupItem nodes={nodes} />
          <RestoreItem onImport={onImport} />
          <form action={signOutAction} onSubmit={clearOfflinePages}>
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-hover"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
              Sign out
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-hover"
      >
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded-full" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-medium text-paper">
            {(user.name[0] ?? "?").toUpperCase()}
          </span>
        )}
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm">{user.name}</span>
          <span className="block truncate text-xs text-muted">{user.email}</span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
      </button>
    </div>
  );
}
