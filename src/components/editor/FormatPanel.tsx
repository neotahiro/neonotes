"use client";
import { useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Code, Indent as IndentIcon, Italic, List, ListChecks, ListOrdered,
  Minus, Outdent, Plus, Quote, Strikethrough, Subscript, Superscript, Underline, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FONTS, FONT_GROUPS } from "@/lib/editor/fonts";
import { DEFAULT_SIZE, emToPx, sizeToEm, stepSize } from "@/lib/editor/fontSize";
import { runIndent } from "@/lib/editor/indentExtension";
import { cleanIndentStyle } from "@/lib/editor/indent";
import type { Spacing } from "@/lib/editor/spacing";
import { useModKey } from "@/hooks/useModKey";
import { HighlightPanel, TextColorPanel } from "./FormatPanels";
import { SpacingPanel } from "./SpacingPanel";

type Block = "paragraph" | "h1" | "h2" | "h3" | "h4" | "caption";
const BLOCKS: { value: Block; label: string }[] = [
  { value: "paragraph", label: "Paragraph" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "h4", label: "Heading 4" },
  { value: "caption", label: "Caption" },
];

function Section({ title, defaultOpen = true, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line py-3 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mb-2 flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted"
      >
        {title}
        <ChevronDown className={cn("h-4 w-4 transition-transform", !open && "-rotate-90")} strokeWidth={1.75} />
      </button>
      {open && <div className="space-y-2.5">{children}</div>}
    </section>
  );
}

const selectClass = "h-10 w-full rounded-md border border-line-strong bg-paper px-2.5 text-sm outline-none focus-visible:border-accent [@media(hover:none)]:h-11";

/** A big square button, like the ones in a word processor's side panel. */
function Tile({ icon: Icon, label, active, disabled, onClick }: { icon: LucideIcon; label: string; active?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-11 items-center justify-center rounded-lg transition-colors disabled:opacity-35 [@media(hover:none)]:h-12",
        active ? "bg-accent-soft text-accent" : "text-ink hover:bg-hover",
      )}
    >
      <Icon className="h-5 w-5" strokeWidth={1.75} />
    </button>
  );
}

interface FormatPanelProps {
  editor: Editor;
  spacing: Spacing;
  onSpacingChange: (next: Spacing) => void;
}

/** Every text option, in groups that fold away. */
export function FormatPanel({ editor, spacing, onSpacingChange }: FormatPanelProps) {
  const mod = useModKey();
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const block: Block = e?.isActive("heading", { level: 1 }) ? "h1"
        : e?.isActive("heading", { level: 2 }) ? "h2"
        : e?.isActive("heading", { level: 3 }) ? "h3"
        : e?.isActive("heading", { level: 4 }) ? "h4"
        : e?.getAttributes("paragraph").caption ? "caption"
        : "paragraph";
      const text = e?.getAttributes("textStyle") ?? {};
      return {
        block,
        family: (text.fontFamily as string | undefined) ?? "",
        size: emToPx(text.fontSize as string | undefined) ?? DEFAULT_SIZE,
        bold: e?.isActive("bold") ?? false,
        italic: e?.isActive("italic") ?? false,
        underline: e?.isActive("underline") ?? false,
        strike: e?.isActive("strike") ?? false,
        sup: e?.isActive("superscript") ?? false,
        sub: e?.isActive("subscript") ?? false,
        code: e?.isActive("code") ?? false,
        quote: e?.isActive("blockquote") ?? false,
        bullet: e?.isActive("bulletList") ?? false,
        ordered: e?.isActive("orderedList") ?? false,
        task: e?.isActive("taskList") ?? false,
        align: (["center", "right", "justify"] as const).find((a) => e?.isActive({ textAlign: a })) ?? "left",
        indentStyle: cleanIndentStyle(e?.getAttributes("paragraph").indentStyle),
      };
    },
  });
  const chain = () => editor.chain().focus();

  const setBlock = (value: Block) => {
    const c = chain();
    if (value === "paragraph") c.setParagraph().setCaption(false).run();
    else if (value === "caption") c.setParagraph().setCaption(true).run();
    else c.setCaption(false).setHeading({ level: Number(value[1]) as 1 | 2 | 3 | 4 }).run();
  };
  const setSize = (px: number) => {
    if (px === DEFAULT_SIZE) chain().unsetFontSize().run();
    else chain().setFontSize(sizeToEm(px)).run();
  };

  return (
    <div>
      <Section title="Text">
        <select aria-label="Paragraph style" value={s.block} onChange={(e) => setBlock(e.target.value as Block)} className={selectClass}>
          {BLOCKS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>
        <select
          aria-label="Font"
          value={s.family}
          onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}
          className={selectClass}
        >
          <option value="">Default font</option>
          {FONT_GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {FONTS.filter((f) => f.group === g).map((f) => <option key={f.css} value={f.css}>{f.label}</option>)}
            </optgroup>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Font size" className="flex h-10 flex-1 items-center justify-between rounded-md border border-line-strong bg-paper px-1 [@media(hover:none)]:h-11">
            <button type="button" aria-label="Smaller text" onClick={() => setSize(stepSize(s.size, -1))} className="flex h-8 w-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"><Minus className="h-4 w-4" /></button>
            <span className="text-sm tabular-nums" aria-live="polite">{s.size}</span>
            <button type="button" aria-label="Larger text" onClick={() => setSize(stepSize(s.size, 1))} className="flex h-8 w-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"><Plus className="h-4 w-4" /></button>
          </div>
          <button type="button" onClick={() => setSize(DEFAULT_SIZE)} className="h-10 rounded-md px-3 text-xs text-muted hover:bg-hover hover:text-ink [@media(hover:none)]:h-11">Reset size</button>
        </div>
        <TextColorPanel editor={editor} onDone={() => undefined} />
        <HighlightPanel editor={editor} onDone={() => undefined} />
      </Section>

      <Section title="Styling">
        <div className="grid grid-cols-4 gap-2">
          <Tile icon={Bold} label={`Bold (${mod}+B)`} active={s.bold} onClick={() => chain().toggleBold().run()} />
          <Tile icon={Italic} label={`Italic (${mod}+I)`} active={s.italic} onClick={() => chain().toggleItalic().run()} />
          <Tile icon={Underline} label={`Underline (${mod}+U)`} active={s.underline} onClick={() => chain().toggleUnderline().run()} />
          <Tile icon={Strikethrough} label={`Strikethrough (${mod}+Shift+S)`} active={s.strike} onClick={() => chain().toggleStrike().run()} />
          <Tile icon={Superscript} label={`Superscript (${mod}+.)`} active={s.sup} onClick={() => chain().toggleSuperscript().run()} />
          <Tile icon={Subscript} label={`Subscript (${mod}+,)`} active={s.sub} onClick={() => chain().toggleSubscript().run()} />
          <Tile icon={Code} label="Code" active={s.code} onClick={() => chain().toggleCode().run()} />
          <Tile icon={Quote} label="Blockquote" active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
        </div>
      </Section>

      <Section title="Alignment">
        <div className="grid grid-cols-4 gap-2">
          <Tile icon={AlignLeft} label="Align left" active={s.align === "left"} onClick={() => chain().setTextAlign("left").run()} />
          <Tile icon={AlignCenter} label="Align centre" active={s.align === "center"} onClick={() => chain().setTextAlign("center").run()} />
          <Tile icon={AlignRight} label="Align right" active={s.align === "right"} onClick={() => chain().setTextAlign("right").run()} />
          <Tile icon={AlignJustify} label="Justify" active={s.align === "justify"} onClick={() => chain().setTextAlign("justify").run()} />
        </div>
      </Section>

      <Section title="Lists and indent">
        <div className="grid grid-cols-4 gap-2">
          <Tile icon={List} label="Bullet list" active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
          <Tile icon={ListOrdered} label="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()} />
          <Tile icon={ListChecks} label="Checklist" active={s.task} onClick={() => chain().toggleTaskList().run()} />
          <span aria-hidden />
          <Tile icon={Outdent} label={`Unindent (${mod}+[)`} onClick={() => runIndent(editor, -1)} />
          <Tile icon={IndentIcon} label={`Indent (${mod}+])`} onClick={() => runIndent(editor, 1)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {([["hanging", "Hanging indent"], ["first", "First-line indent"]] as const).map(([style, label]) => (
            <button
              key={style}
              type="button"
              aria-pressed={s.indentStyle === style}
              onClick={() => chain().toggleIndentStyle(style).run()}
              className={cn(
                "h-11 rounded-lg px-2 text-sm transition-colors [@media(hover:none)]:h-12",
                s.indentStyle === style ? "bg-accent-soft text-accent" : "text-ink hover:bg-hover",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">Hanging indent keeps the first line out and indents the rest, as APA reference lists need. Press it again to turn it off.</p>
      </Section>

      <Section title="Spacing" defaultOpen={false}>
        <SpacingPanel spacing={spacing} onChange={onSpacingChange} />
      </Section>
    </div>
  );
}
