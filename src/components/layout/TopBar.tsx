"use client";
import type { ReactNode } from "react";
import { CalendarDays, ChevronRight, PanelLeft, PanelLeftClose, PanelRight, Search } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Theme } from "@/hooks/useTheme";
import { useModKey } from "@/hooks/useModKey";
import type { SaveStatus } from "@/hooks/useWorkspace";
import { cn } from "@/lib/utils";

interface TopBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  crumbs: string[];
  status: SaveStatus;
  onRetry: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  /** The goal, focus and timer buttons. */
  tools?: ReactNode;
  /** The right-hand side panel's button, shown while the panel is closed. Null when there is no note to use it with. */
  onOpenRight?: (() => void) | null;
  /** Opens the search across all notes. */
  onSearch?: () => void;
  /** Opens the writing progress page. */
  onProgress?: () => void;
  /** Pictures still waiting to be saved to Google Drive. */
  picturesWaiting?: number;
}

const statusText: Record<SaveStatus, string> = {
  loading: "",
  saving: "Saving…",
  synced: "Saved",
  offline: "Saved on this device. Drive sync will retry.",
  reauth: "Drive disconnected. Sign out and sign in again.",
  error: "Not saved. Check your connection.",
};

const tone: Record<SaveStatus, string> = {
  loading: "hidden",
  saving: "hidden text-muted sm:inline",
  synced: "hidden text-muted sm:inline",
  offline: "text-muted",
  reauth: "text-danger",
  error: "text-danger",
};

export function TopBar({ sidebarOpen, onToggleSidebar, crumbs, status, onRetry, theme, onToggleTheme, tools, onOpenRight, onSearch, onProgress, picturesWaiting = 0 }: TopBarProps) {
  const mod = useModKey();
  return (
    <header className="quiet-bar relative flex motion-safe:transition-opacity motion-safe:duration-300 h-12 shrink-0 items-center gap-2 px-3">
      <IconButton
        icon={sidebarOpen ? PanelLeftClose : PanelLeft}
        label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
        shortcut={`${mod}+\\`}
        onClick={onToggleSidebar}
      />
      {onSearch && <IconButton icon={Search} label="Search all notes" shortcut={`${mod}+Shift+F`} onClick={onSearch} />}
      {onProgress && <IconButton icon={CalendarDays} label="Writing progress" onClick={onProgress} />}
      <nav aria-label="Location" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1 text-sm">
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={i} className={cn("flex items-center gap-1", last ? "min-w-0" : "hidden min-w-0 shrink sm:flex")}>
                <span className={cn("truncate", last ? "font-medium text-ink" : "max-w-[10rem] text-muted")}>{crumb}</span>
                {!last && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden />}
              </li>
            );
          })}
        </ol>
      </nav>
      {tools}
      <span aria-hidden className="mx-0.5 hidden h-5 w-px shrink-0 bg-line sm:block" />
      {picturesWaiting > 0 && (
        <span role="status" className="shrink-0 text-xs text-muted" title="Pictures are saved to Google Drive in the background">
          Uploading {picturesWaiting} picture{picturesWaiting === 1 ? "" : "s"}…
        </span>
      )}
      {status === "offline" ? (
        <button
          type="button"
          onClick={onRetry}
          title="Try syncing now"
          className={cn("max-w-[45%] truncate text-xs underline-offset-2 hover:underline", tone[status])}
        >
          {statusText[status]} Retry now
        </button>
      ) : (
        <span role="status" aria-live="polite" title={status === "synced" ? "Saved to Google Drive" : undefined} className={cn("max-w-[45%] truncate text-xs", tone[status])}>
          {statusText[status]}
        </span>
      )}
      <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      {onOpenRight && <IconButton icon={PanelRight} label="Show side panel" onClick={onOpenRight} className="max-sm:hidden" />}
    </header>
  );
}
