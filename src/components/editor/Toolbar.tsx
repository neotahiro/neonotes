"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Ellipsis, Highlighter, Indent, Italic,
  Link2, List, ListChecks, ListOrdered, MessageSquarePlus, Omega, Outdent, Quote, Redo2, Strikethrough, Subscript, Superscript, Type, Underline, Undo2,
  type LucideIcon,
} from "lucide-react";
import { evenColumns, hasColumnWidths } from "@/lib/editor/tableResizeExtension";
import { cn } from "@/lib/utils";
import { OPEN_SYMBOLS } from "@/lib/editor/slashItems";
import { runIndent } from "@/lib/editor/indentExtension";
import { toHex } from "@/lib/editor/palette";
import { FontPanel, HighlightPanel, TextColorPanel } from "./FormatPanels";
import { SymbolPanel } from "./SymbolPanel";
import { useLastColor } from "@/hooks/useLastColor";
import { IconButton } from "@/components/ui/IconButton";
import { useModKey } from "@/hooks/useModKey";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import type { Spacing } from "@/lib/editor/spacing";

/** Returns a safe address, or null if it can't be used. Only http, https and mailto are allowed. */
function parseUrl(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return /^(https?:|mailto:)/i.test(url) ? url : null;
  return `https://${url}`;
}

type FormatPanel = "font" | "color" | "highlight" | "symbols";

const Divider = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />;

/** Extra buttons (and the panel they open) supplied by the editor, such as "Link to note". */
export interface ToolbarExtra {
  buttons: { id: string; icon: LucideIcon; label: string; shortcut?: string; active: boolean; onClick: () => void }[];
  panel: ReactNode;
  onClose: () => void;
}

/** One group of tools. On a narrow screen the groups wrap onto more rows instead of scrolling sideways. */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center gap-0.5">
      {children}
    </div>
  );
}

/** A capital A, for the text colour button. */
const TextColorIcon = (({ className }: { className?: string }) => (
  <span aria-hidden className={`${className ?? ""} text-[17px] font-semibold leading-none`}>A</span>
)) as unknown as LucideIcon;

const tableButton = "h-7 shrink-0 rounded-md px-2 text-xs transition-colors hover:bg-hover";

interface ToolbarProps {
  editor: Editor;
  extra?: ToolbarExtra;
  /** Called with how many pixels of the writing area the toolbar (and any open panel) covers. 0 when it goes away. */
  onCoveredChange?: (px: number) => void;
  spacing: Spacing;
  onSpacingChange: (next: Spacing) => void;
  /** Phone only: opens the side panel as a sheet. */
  onMore?: () => void;
}

/** The small arrow beside a colour button: opens the colours to pick another one. */
function MoreColors({ label, open, onClick }: { label: string; open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
      className={cn(
        "-ml-1 mr-0.5 inline-flex h-9 w-4 shrink-0 items-center justify-center rounded-md transition-colors [@media(hover:none)]:h-10",
        open ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-ink",
      )}
    >
      <ChevronDown className="h-3 w-3" strokeWidth={2} />
    </button>
  );
}

export function Toolbar({ editor, extra, spacing, onSpacingChange, onMore, onCoveredChange }: ToolbarProps) {
  const mod = useModKey();
  const keyboard = useKeyboardInset();
  const [linkOpen, setLinkOpen] = useState(false);
  const [fmt, setFmt] = useState<FormatPanel | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const coveredRef = useRef(onCoveredChange);
  coveredRef.current = onCoveredChange;

  // Tell the editor how much of the writing area is hidden under the toolbar, so it can keep your cursor above it.
  // This changes when a panel opens or closes, when the phone's keyboard comes up, and when the window is resized.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const area = root?.offsetParent as HTMLElement | null;
    if (!root || !area) return;
    const report = () => coveredRef.current?.(Math.max(0, area.getBoundingClientRect().bottom - root.getBoundingClientRect().top));
    report();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(report);
    observer?.observe(root);
    observer?.observe(area);
    window.addEventListener("resize", report);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", report);
      coveredRef.current?.(0);
    };
  }, [keyboard]);
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState("");
  const [hasTarget, setHasTarget] = useState(true);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e?.can().undo() ?? false,
      canRedo: e?.can().redo() ?? false,
      p: e?.isActive("paragraph") ?? false,
      h1: e?.isActive("heading", { level: 1 }) ?? false,
      h2: e?.isActive("heading", { level: 2 }) ?? false,
      h3: e?.isActive("heading", { level: 3 }) ?? false,
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      underline: e?.isActive("underline") ?? false,
      strike: e?.isActive("strike") ?? false,
      sup: e?.isActive("superscript") ?? false,
      sub: e?.isActive("subscript") ?? false,
      bullet: e?.isActive("bulletList") ?? false,
      ordered: e?.isActive("orderedList") ?? false,
      quote: e?.isActive("blockquote") ?? false,
      link: e?.isActive("link") ?? false,
      task: e?.isActive("taskList") ?? false,
      inTable: e?.isActive("table") ?? false,
      sizedTable: hasColumnWidths(e),
      align: (["center", "right", "justify"] as const).find((a) => e?.isActive({ textAlign: a })) ?? "left",
      color: toHex(e?.getAttributes("textStyle").color as string | undefined),
      highlight: toHex(e?.getAttributes("highlight").color as string | undefined),
    }),
  });
  const chain = () => editor.chain().focus();
  const lastText = useLastColor("text");
  const lastHighlight = useLastColor("highlight");

  // One click puts the last colour you picked on the selected text (or on what you type next); click again to take it off.
  // The first time, before any colour was picked, it opens the colours instead.
  const applyLastText = () => {
    if (!lastText) { toggleFmt("color"); return; }
    if (s.color === lastText) chain().unsetColor().removeEmptyTextStyle().run();
    else chain().setColor(lastText).run();
    setFmt(null);
  };
  const applyLastHighlight = () => {
    if (!lastHighlight) { toggleFmt("highlight"); return; }
    if (s.highlight === lastHighlight) chain().unsetHighlight().run();
    else chain().setHighlight({ color: lastHighlight }).run();
    setFmt(null);
  };

  const openLink = useCallback(() => {
    const existing = (editor.getAttributes("link").href as string | undefined) ?? "";
    setLinkValue(existing);
    setLinkError("");
    setHasTarget(!editor.state.selection.empty || editor.isActive("link"));
    setFmt(null);
    extraRef.current?.onClose();
    setLinkOpen(true);
  }, [editor]);

  const closeLink = () => {
    setLinkOpen(false);
    editor.commands.focus();
  };

  const applyLink = () => {
    const href = parseUrl(linkValue);
    if (!href) {
      setLinkError("Enter a web address (http or https) or an email link (mailto).");
      return;
    }
    chain().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  const removeLink = () => {
    chain().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && editor.isFocused) {
        e.preventDefault();
        openLink();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, openLink]);

  // The font and colour panels close when you click or tap anywhere outside them, or press Escape.
  const panelOpen = fmt !== null || Boolean(extra?.panel);
  useEffect(() => {
    if (!panelOpen) return;
    const close = () => { setFmt(null); extraRef.current?.onClose(); };
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [panelOpen]);

  // The "/symbol" command in the note opens the symbols.
  useEffect(() => {
    const open = () => {
      setLinkOpen(false);
      extraRef.current?.onClose();
      setFmt("symbols");
    };
    window.addEventListener(OPEN_SYMBOLS, open);
    return () => window.removeEventListener(OPEN_SYMBOLS, open);
  }, []);

  const toggleFmt = (which: FormatPanel) => {
    setLinkOpen(false);
    extraRef.current?.onClose();
    setFmt((f) => (f === which ? null : which));
  };

  const closeAll = () => {
    setLinkOpen(false);
    setFmt(null);
  };
  const comments = extra?.buttons.find((b) => b.id === "comments");
  return (
    // Floats at the bottom of the writing space. On a phone it is full width and sits above the keyboard.
    <div
      ref={rootRef}
      className="quiet-bar motion-safe:transition-opacity motion-safe:duration-300 pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center sm:px-4 sm:pb-4"
      style={{ bottom: Math.max(0, keyboard - 32) }}
    >
      {s.inTable && (
        <div
          role="toolbar"
          aria-label="Table"
          onMouseDown={(e) => e.preventDefault()}
          className="pointer-events-auto mb-0 flex w-full items-center gap-0.5 overflow-x-auto border-t border-line bg-sidebar px-3 py-1.5 sm:mb-2 sm:w-auto sm:max-w-full sm:rounded-xl sm:border sm:shadow-lg"
        >
          <span className="shrink-0 pr-1 text-xs text-muted">Table</span>
          <button type="button" className={tableButton} onClick={() => chain().addRowBefore().run()}>Row above</button>
          <button type="button" className={tableButton} onClick={() => chain().addRowAfter().run()}>Row below</button>
          <button type="button" className={tableButton} onClick={() => chain().addColumnBefore().run()}>Column left</button>
          <button type="button" className={tableButton} onClick={() => chain().addColumnAfter().run()}>Column right</button>
          {s.sizedTable && <button type="button" className={tableButton} onClick={() => evenColumns(editor)}>Even columns</button>}
          <Divider />
          <button type="button" className={tableButton} onClick={() => chain().toggleHeaderRow().run()}>Header row</button>
          <button type="button" className={tableButton} onClick={() => chain().deleteRow().run()}>Delete row</button>
          <button type="button" className={tableButton} onClick={() => chain().deleteColumn().run()}>Delete column</button>
          <button type="button" className={`${tableButton} text-danger`} onClick={() => chain().deleteTable().run()}>Delete table</button>
        </div>
      )}
      {extra?.panel && (
        <div className="pointer-events-auto max-h-[45vh] w-full overflow-y-auto border-t border-line bg-sidebar px-3 py-3 sm:mb-2 sm:w-[26rem] sm:max-w-full sm:rounded-xl sm:border sm:shadow-lg">
          {extra.panel}
        </div>
      )}
      {fmt === "symbols" && (
        <div className="pointer-events-auto max-h-[55vh] w-full overflow-y-auto border-t border-line bg-sidebar px-3 py-3 sm:mb-2 sm:w-[26rem] sm:max-w-full sm:rounded-xl sm:border sm:shadow-lg">
          <SymbolPanel editor={editor} onClose={() => setFmt(null)} />
        </div>
      )}
      {fmt && fmt !== "symbols" && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="pointer-events-auto max-h-[45vh] w-full overflow-y-auto border-t border-line bg-sidebar px-3 py-3 sm:mb-2 sm:w-[26rem] sm:max-w-full sm:rounded-xl sm:border sm:shadow-lg"
        >
          {fmt === "font" && <FontPanel editor={editor} onDone={() => setFmt(null)} />}
          {fmt === "color" && <TextColorPanel editor={editor} onDone={() => setFmt(null)} />}
          {fmt === "highlight" && <HighlightPanel editor={editor} onDone={() => setFmt(null)} />}
        </div>
      )}
      {linkOpen && (
        <div className="pointer-events-auto w-full border-t border-line bg-sidebar px-3 py-2 sm:mb-2 sm:w-auto sm:min-w-[28rem] sm:max-w-full sm:rounded-xl sm:border sm:shadow-lg">
          {hasTarget ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => { e.preventDefault(); applyLink(); }}
            >
              <input
                autoFocus
                value={linkValue}
                onChange={(e) => { setLinkValue(e.target.value); setLinkError(""); }}
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); closeLink(); } }}
                placeholder="Paste or type a web address"
                aria-label="Link address"
                aria-invalid={!!linkError}
                className="h-8 min-w-0 flex-1 basis-56 rounded-md border border-line-strong bg-paper px-2.5 text-sm outline-none placeholder:text-muted focus:border-accent"
              />
              <button type="submit" className="h-8 rounded-md bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90">
                Apply
              </button>
              {s.link && (
                <button type="button" onClick={removeLink} className="h-8 rounded-md px-3 text-sm transition-colors hover:bg-hover">
                  Remove link
                </button>
              )}
              <button type="button" onClick={closeLink} className="h-8 rounded-md px-3 text-sm text-muted transition-colors hover:bg-hover">
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2 text-sm text-muted">
              <p>Select the text you want to turn into a link, then try again.</p>
              <button type="button" onClick={closeLink} className="h-8 rounded-md px-3 transition-colors hover:bg-hover">
                Close
              </button>
            </div>
          )}
          {linkError && <p role="alert" className="mt-1.5 text-xs text-danger">{linkError}</p>}
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Formatting"
        onMouseDown={(e) => e.preventDefault()}
        className="pointer-events-auto flex w-full flex-nowrap items-center justify-start gap-x-0.5 overflow-x-auto border-t border-line bg-paper px-2 py-1.5 sm:w-auto sm:max-w-full sm:flex-wrap sm:justify-center sm:overflow-visible sm:rounded-xl sm:border sm:bg-paper/95 sm:px-3 sm:shadow-lg sm:shadow-black/10 sm:backdrop-blur"
      >
        <Group label="History">
          <IconButton size="lg" icon={Undo2} label="Undo" shortcut={`${mod}+Z`} disabled={!s.canUndo} onClick={() => chain().undo().run()} />
          <IconButton size="lg" icon={Redo2} label="Redo" shortcut={`${mod}+Shift+Z`} disabled={!s.canRedo} onClick={() => chain().redo().run()} />
        </Group>
        <Divider />
        <Group label="Font and colour">
          <IconButton size="lg" icon={Type} label="Font" active={fmt === "font"} onClick={() => toggleFmt("font")} />
          <IconButton size="lg" icon={TextColorIcon} label="Text colour" shortcut="applies the last colour" active={!!lastText && s.color === lastText} onClick={applyLastText} className="relative" bar={lastText ?? s.color ?? "var(--line-strong)"} />
          <MoreColors label="Choose text colour" open={fmt === "color"} onClick={() => toggleFmt("color")} />
          <IconButton size="lg" icon={Highlighter} label="Highlight" shortcut="applies the last colour" active={!!lastHighlight && s.highlight === lastHighlight} onClick={applyLastHighlight} className="relative" bar={lastHighlight ?? s.highlight ?? "var(--line-strong)"} />
          <MoreColors label="Choose highlight colour" open={fmt === "highlight"} onClick={() => toggleFmt("highlight")} />
        </Group>
        <Divider />
        <Group label="Text style">
          <IconButton size="lg" icon={Bold} label="Bold" shortcut={`${mod}+B`} active={s.bold} onClick={() => chain().toggleBold().run()} />
          <IconButton size="lg" icon={Italic} label="Italic" shortcut={`${mod}+I`} active={s.italic} onClick={() => chain().toggleItalic().run()} />
          <IconButton size="lg" icon={Underline} label="Underline" shortcut={`${mod}+U`} active={s.underline} onClick={() => chain().toggleUnderline().run()} />
          <IconButton size="lg" icon={Strikethrough} label="Strikethrough" shortcut={`${mod}+Shift+S`} active={s.strike} onClick={() => chain().toggleStrike().run()} />
          <IconButton size="lg" icon={Superscript} label="Superscript" shortcut={`${mod}+.`} active={s.sup} onClick={() => chain().toggleSuperscript().run()} />
          <IconButton size="lg" icon={Subscript} label="Subscript" shortcut={`${mod}+,`} active={s.sub} onClick={() => chain().toggleSubscript().run()} />
        </Group>
        <Divider />
        <Group label="Alignment">
          <IconButton size="lg" icon={AlignLeft} label="Align left" shortcut={`${mod}+Shift+L`} active={s.align === "left"} onClick={() => chain().setTextAlign("left").run()} />
          <IconButton size="lg" icon={AlignCenter} label="Align centre" shortcut={`${mod}+Shift+E`} active={s.align === "center"} onClick={() => chain().setTextAlign("center").run()} />
          <IconButton size="lg" icon={AlignRight} label="Align right" shortcut={`${mod}+Shift+R`} active={s.align === "right"} onClick={() => chain().setTextAlign("right").run()} />
          <IconButton size="lg" icon={AlignJustify} label="Justify" shortcut={`${mod}+Shift+J`} active={s.align === "justify"} onClick={() => chain().setTextAlign("justify").run()} />
        </Group>
        <Divider />
        <Group label="Lists">
          <IconButton size="lg" icon={List} label="Bullet list" shortcut={`${mod}+Shift+8`} active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
          <IconButton size="lg" icon={ListOrdered} label="Numbered list" shortcut={`${mod}+Shift+7`} active={s.ordered} onClick={() => chain().toggleOrderedList().run()} />
          <IconButton size="lg" icon={ListChecks} label="Checklist" shortcut={`${mod}+Shift+9`} active={s.task} onClick={() => chain().toggleTaskList().run()} />
        </Group>
        <Divider />
        <Group label="Insert">
          <IconButton size="lg" icon={Link2} label="Link" shortcut={`${mod}+K`} active={s.link || linkOpen} onClick={openLink} />
          <IconButton size="lg" icon={Quote} label="Blockquote" shortcut={`${mod}+Shift+B`} active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
          <IconButton size="lg" icon={Omega} label="Symbols" active={fmt === "symbols"} onClick={() => toggleFmt("symbols")} />
        </Group>
        <Divider />
        <Group label="Indent and comments">
          <IconButton size="lg" icon={Outdent} label="Unindent" shortcut={`${mod}+[`} onClick={() => runIndent(editor, -1)} />
          <IconButton size="lg" icon={Indent} label="Indent" shortcut={`${mod}+]`} onClick={() => runIndent(editor, 1)} />
          {comments && (
            <IconButton size="lg" icon={MessageSquarePlus} label="Comments" active={comments.active} onClick={() => { closeAll(); comments.onClick(); }} />
          )}
        </Group>
        <Divider />
        {onMore && (
          <>
            <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line sm:hidden" />
            <IconButton size="lg" icon={Ellipsis} label="More: all text options and tools" onClick={() => { closeAll(); onMore(); }} className="sm:hidden" />
          </>
        )}
      </div>
    </div>
  );
}
