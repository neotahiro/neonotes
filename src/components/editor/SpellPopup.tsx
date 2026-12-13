"use client";
import { useEffect } from "react";
import { BookPlus, EyeOff } from "lucide-react";
import type { SpellClick } from "@/lib/editor/spellExtension";

const WIDTH = 224;
const HEIGHT = 260;

interface Props {
  click: SpellClick;
  suggestions: string[];
  onReplace: (text: string) => void;
  onAdd: () => void;
  onIgnore: () => void;
  onClose: () => void;
}

/** The small menu under a misspelled word: suggestions, Add to dictionary, Ignore. */
export function SpellPopup({ click, suggestions, onReplace, onAdd, onIgnore, onClose }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const down = (e: MouseEvent | TouchEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-spell-popup]")) onClose();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", down);
    window.addEventListener("touchstart", down);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("touchstart", down);
    };
  }, [onClose]);

  const viewH = window.visualViewport?.height ?? window.innerHeight;
  const left = Math.max(8, Math.min(click.rect.left, window.innerWidth - WIDTH - 8));
  const below = click.rect.bottom + 6 + HEIGHT <= viewH;
  const style = below ? { left, top: click.rect.bottom + 6 } : { left, bottom: window.innerHeight - click.rect.top + 6 };
  const row = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-hover";

  return (
    <div
      data-spell-popup
      role="menu"
      aria-label={`Spelling of ${click.word}`}
      style={{ ...style, width: WIDTH, maxHeight: HEIGHT }}
      className="fixed z-40 overflow-y-auto rounded-xl border border-line bg-paper p-1.5 shadow-lg"
      onMouseDown={(e) => e.preventDefault()}
    >
      {suggestions.length ? (
        suggestions.map((s) => (
          <button key={s} type="button" role="menuitem" className={`${row} font-medium`} onClick={() => onReplace(s)}>
            {s}
          </button>
        ))
      ) : (
        <p className="px-2.5 py-2 text-sm text-muted">No suggestions</p>
      )}
      <div className="my-1 border-t border-line" />
      <button type="button" role="menuitem" className={row} onClick={onAdd}>
        <BookPlus className="h-4 w-4 text-muted" /> Add to dictionary
      </button>
      <button type="button" role="menuitem" className={row} onClick={onIgnore}>
        <EyeOff className="h-4 w-4 text-muted" /> Ignore
      </button>
    </div>
  );
}
