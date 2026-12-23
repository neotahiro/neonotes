"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { applyPalette, cleanPalette, DEFAULT_PALETTE, PALETTE_KEY, PALETTES } from "@/lib/theme/palettes";
import { cn } from "@/lib/utils";

/** The colour themes as small samples. Each shows its light or dark side to match what is on screen. */
export function ThemePicker() {
  const [chosen, setChosen] = useState(DEFAULT_PALETTE);
  useEffect(() => setChosen(cleanPalette(document.documentElement.getAttribute("data-palette"))), []);

  const choose = (id: string) => {
    setChosen(id);
    applyPalette(id);
    try { localStorage.setItem(PALETTE_KEY, id); } catch { /* storage unavailable */ }
  };

  return (
    <div className="border-b border-line px-1 pb-2">
      <p id="theme-picker-label" className="px-1 py-1.5 text-sm">Theme</p>
      <div role="group" aria-labelledby="theme-picker-label" className="grid grid-cols-4 gap-1">
        {PALETTES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={chosen === p.id}
            onClick={() => choose(p.id)}
            className={cn("flex min-w-0 flex-col items-center gap-1 rounded-md px-0.5 py-1.5 transition-colors hover:bg-hover", chosen === p.id && "bg-accent-soft")}
          >
            <span
              aria-hidden
              style={{
                "--l-page": p.light.page, "--l-side": p.light.sidebar, "--l-accent": p.light.accent,
                "--d-page": p.dark.page, "--d-side": p.dark.sidebar, "--d-accent": p.dark.accent,
              } as CSSProperties}
              className={cn(
                "relative h-8 w-8 overflow-hidden rounded-full border border-line-strong",
                "bg-[linear-gradient(90deg,var(--l-side)_40%,var(--l-page)_40%)] dark:bg-[linear-gradient(90deg,var(--d-side)_40%,var(--d-page)_40%)]",
                chosen === p.id && "ring-2 ring-accent ring-offset-1 ring-offset-paper",
              )}
            >
              <span className="absolute bottom-2 right-1.5 h-2.5 w-2.5 rounded-full bg-[var(--l-accent)] dark:bg-[var(--d-accent)]" />
            </span>
            <span className="w-full truncate text-center text-[11px] leading-tight">
              <span className="dark:hidden">{p.name}</span>
              <span className="hidden dark:inline">{p.darkName}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
