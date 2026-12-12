import type { MouseEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  /** Shown in the tooltip, e.g. "Ctrl+B". */
  shortcut?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  /** A thin coloured line under the icon, to show the colour in use (text colour, highlight). */
  bar?: string;
}

export function IconButton({ icon: Icon, label, shortcut, onClick, active, disabled, size = "md", className, bar }: IconButtonProps) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md transition-colors disabled:opacity-35",
        size === "lg" ? "h-9 w-9 [@media(hover:none)]:h-10 [@media(hover:none)]:w-10" : size === "md" ? "h-8 w-8" : "h-6 w-6",
        active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-ink",
        className,
      )}
    >
      {bar !== undefined && <span aria-hidden className="absolute inset-x-2 bottom-1 h-[3px] rounded-full" style={{ background: bar }} />}
      <Icon className={size === "lg" ? "h-[18px] w-[18px]" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} strokeWidth={1.75} />
    </button>
  );
}
