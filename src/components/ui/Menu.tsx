"use client";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type MenuItem =
  | { kind: "item"; label: string; onSelect: () => void; disabled?: boolean; icon?: LucideIcon; /** Shown in red, for things like Delete. */ danger?: boolean }
  | { kind: "heading"; label: string }
  | { kind: "separator" };

interface MenuProps {
  /** The button the menu opens from. */
  anchor: DOMRect;
  items: MenuItem[];
  label: string;
  onClose: () => void;
}

const WIDTH = 208;

/** A small pop-up menu next to a button. Closes when you pick something, click elsewhere, scroll, or press Escape. */
export function Menu({ anchor, items, label, onClose }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: -9999 });

  useLayoutEffect(() => {
    const el = ref.current;
    const height = el?.offsetHeight ?? 0;
    const left = Math.max(8, Math.min(anchor.right - WIDTH, window.innerWidth - WIDTH - 8));
    const below = anchor.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, anchor.top - height - 4) : below;
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const onArrows = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      onKeyDown={onArrows}
      style={{ left: pos.left, top: pos.top, width: WIDTH }}
      className="fixed z-50 rounded-xl border border-line bg-paper p-1 shadow-lg"
    >
      {items.map((item, i) => {
        if (item.kind === "separator") return <div key={i} role="separator" className="my-1 border-t border-line" />;
        if (item.kind === "heading") {
          return <p key={i} className="px-2.5 pb-0.5 pt-1.5 text-xs font-medium text-muted">{item.label}</p>;
        }
        const Icon = item.icon;
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => { item.onSelect(); onClose(); }}
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:outline-none disabled:opacity-40 disabled:hover:bg-transparent",
              item.danger && "text-red-600 dark:text-red-400",
            )}
          >
            {Icon && <Icon className={cn("h-4 w-4 shrink-0", item.danger ? "text-red-600 dark:text-red-400" : "text-muted")} strokeWidth={1.75} />}
            {item.label}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
