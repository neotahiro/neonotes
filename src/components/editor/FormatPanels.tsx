"use client";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { FONTS, FONT_GROUPS } from "@/lib/editor/fonts";
import { setLastColor } from "@/lib/editor/lastColors";
import { HIGHLIGHT_COLORS, TEXT_COLORS, toHex, type Swatch } from "@/lib/editor/palette";

const textButton = "h-8 rounded-md px-2.5 text-xs text-muted transition-colors hover:bg-hover hover:text-ink";

function SwatchButton({ color, label, active, onClick }: { color: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      style={{ background: color }}
      className={cn(
        "h-8 w-8 shrink-0 rounded-full border border-black/10 dark:border-white/20 [@media(hover:none)]:h-9 [@media(hover:none)]:w-9",
        active && "ring-2 ring-accent ring-offset-2 ring-offset-sidebar",
      )}
    />
  );
}

/** The font list, opened from the toolbar's font button. */
export function FontPanel({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const family = useEditorState({ editor, selector: ({ editor: e }) => (e?.getAttributes("textStyle").fontFamily as string | undefined) ?? null });
  const pick = (css: string | null) => {
    const c = editor.chain().focus();
    if (css) c.setFontFamily(css).run();
    else c.unsetFontFamily().run();
    onDone();
  };
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => pick(null)}
        aria-pressed={family === null}
        className={cn("h-9 w-full rounded-md px-2.5 text-left text-sm transition-colors", family === null ? "bg-accent-soft text-accent" : "hover:bg-hover")}
      >
        Default font
      </button>
      {FONT_GROUPS.map((group) => (
        <div key={group}>
          <p className="mb-1 text-[11px] text-muted">{group}</p>
          <div className="grid grid-cols-2 gap-1">
            {FONTS.filter((f) => f.group === group).map((f) => (
              <button
                key={f.css}
                type="button"
                onClick={() => pick(f.css)}
                aria-pressed={family === f.css}
                style={{ fontFamily: f.css }}
                className={cn("h-10 truncate rounded-md px-2.5 text-left text-base transition-colors", family === f.css ? "bg-accent-soft text-accent" : "hover:bg-hover")}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SwatchPanel({ title, swatches, current, onPick, onClear, clearLabel }: { title: string; swatches: Swatch[]; current: string | null; onPick: (value: string) => void; onClear: () => void; clearLabel: string }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" className={textButton} onClick={onClear}>{clearLabel}</button>
        {swatches.map((c) => (
          <SwatchButton key={c.value} color={c.value} label={c.name} active={current === c.value} onClick={() => onPick(c.value)} />
        ))}
      </div>
    </div>
  );
}

/** Text colours, opened from the toolbar's colour button. */
export function TextColorPanel({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const color = useEditorState({ editor, selector: ({ editor: e }) => toHex(e?.getAttributes("textStyle").color as string | undefined) });
  return (
    <SwatchPanel
      title="Text colour"
      swatches={TEXT_COLORS}
      current={color}
      clearLabel="Default"
      onClear={() => { editor.chain().focus().unsetColor().removeEmptyTextStyle().run(); onDone(); }}
      onPick={(value) => { setLastColor("text", value); editor.chain().focus().setColor(value).run(); onDone(); }}
    />
  );
}

/** Highlight colours, opened from the toolbar's highlight button. */
export function HighlightPanel({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const color = useEditorState({ editor, selector: ({ editor: e }) => toHex(e?.getAttributes("highlight").color as string | undefined) });
  return (
    <SwatchPanel
      title="Highlight"
      swatches={HIGHLIGHT_COLORS}
      current={color}
      clearLabel="None"
      onClear={() => { editor.chain().focus().unsetHighlight().run(); onDone(); }}
      onPick={(value) => { setLastColor("highlight", value); editor.chain().focus().setHighlight({ color: value }).run(); onDone(); }}
    />
  );
}
