"use client";

interface FocusPanelProps {
  dim: boolean;
  onDimChange: (dim: boolean) => void;
  onStart: () => void;
  disabled: boolean;
  typewriter: boolean;
  onTypewriterChange: (on: boolean) => void;
  slash: boolean;
  onSlashChange: (on: boolean) => void;
  symbolKeys: boolean;
  onSymbolKeysChange: (on: boolean) => void;
  quiet: boolean;
  onQuietChange: (on: boolean) => void;
}

export function FocusPanel({ dim, onDimChange, onStart, disabled, typewriter, onTypewriterChange, slash, onSlashChange, symbolKeys, onSymbolKeysChange, quiet, onQuietChange }: FocusPanelProps) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-medium">Focus mode</h2>
        <p className="text-xs text-muted">
          Hides the sidebar, top bar, toolbar and counters so only your writing is left. Press Esc, or tap the small button in the corner, to come back.
        </p>
      </div>
      <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
        <span>
          Dim other paragraphs
          <span className="block text-xs text-muted">Only the paragraph you’re in stays bright.</span>
        </span>
        <input type="checkbox" checked={dim} onChange={(e) => onDimChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
      </label>
      <button
        type="button"
        onClick={onStart}
        disabled={disabled}
        className="h-9 w-full rounded-md bg-accent text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {disabled ? "Open a note first" : "Start focus mode"}
      </button>

      <div className="space-y-2 border-t border-line pt-3">
        <h2 className="text-sm font-medium">Writing options</h2>
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>
            Typewriter scrolling
            <span className="block text-xs text-muted">
              Keeps the line you’re typing at the same height on the screen. The text moves up instead of your eyes moving down. Works in and out of focus mode.
            </span>
          </span>
          <input type="checkbox" checked={typewriter} onChange={(e) => onTypewriterChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>
            Slash menu
            <span className="block text-xs text-muted">
              Type / at the start of a line to insert a heading, list, table, divider and more.
            </span>
          </span>
          <input type="checkbox" checked={slash} onChange={(e) => onSlashChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>
            Symbol shortcuts
            <span className="block text-xs text-muted">
              Typing (c) gives ©, (r) ®, (tm) ™, +/- ±, != ≠, &lt;= ≤, &gt;= ≥, and 1/2 ½ (also ⅓ ⅔ ¼ ¾) once you type the space. Backspace straight after brings back what you typed.
            </span>
          </span>
          <input type="checkbox" checked={symbolKeys} onChange={(e) => onSymbolKeysChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>
            Quiet while typing
            <span className="block text-xs text-muted">
              The sidebar, top bar and toolbar fade away while you write. They come back when you move the mouse, click or touch the screen.
            </span>
          </span>
          <input type="checkbox" checked={quiet} onChange={(e) => onQuietChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
        </label>
      </div>
    </div>
  );
}
