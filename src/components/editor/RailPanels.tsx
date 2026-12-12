"use client";
import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Asterisk, Code2, Download, FileSymlink, FileText, Globe, ImagePlus, Minus, Printer, Quote, Table as TableIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/export/exportNote";
import type { NoteRef } from "@/lib/editor/noteLinks";
import { collectFootnotes } from "@/lib/editor/annotations";
import { FootnotePanel } from "./FootnotePanel";
import { NoteLinkPicker } from "./NoteLinkPicker";

const big = "flex h-12 items-center gap-3 rounded-lg border border-line bg-raised px-3 text-left text-sm transition-colors hover:bg-hover disabled:opacity-40";

function Action({ icon: Icon, label, hint, onClick, disabled, active }: { icon: LucideIcon; label: string; hint?: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={active} className={cn(big, active && "border-accent bg-accent-soft text-accent")}>
      <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
      </span>
    </button>
  );
}

/** Things to put into the note. */
export function InsertPanel({ editor, notes, currentId, onPicture, onFootnote, onTable }: {
  editor: Editor; notes: NoteRef[]; currentId: string | null; onPicture: () => void; onFootnote: () => void; onTable: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const chain = () => editor.chain().focus();
  return (
    <div className="space-y-2 pt-1">
      <Action icon={ImagePlus} label="Picture" hint="From this device" onClick={onPicture} />
      <Action icon={FileSymlink} label="Link to note" hint="Or type [[" active={linking} onClick={() => setLinking((v) => !v)} />
      {linking && (
        <div className="rounded-lg border border-line p-2">
          <NoteLinkPicker editor={editor} notes={notes} currentId={currentId} onDone={() => setLinking(false)} />
        </div>
      )}
      <Action icon={TableIcon} label="Table" hint="Set it up in the Table tab" onClick={onTable} />
      <Action icon={Asterisk} label="Footnote" onClick={onFootnote} />
      <Action icon={Minus} label="Divider" hint="Or type ---" onClick={() => chain().setHorizontalRule().run()} />
      <Action icon={Quote} label="Blockquote" onClick={() => chain().toggleBlockquote().run()} />
      <Action icon={Code2} label="Code block" onClick={() => chain().toggleCodeBlock().run()} />
    </div>
  );
}

const small = "h-10 rounded-md border border-line bg-raised px-2 text-sm transition-colors hover:bg-hover disabled:opacity-40";

/** Make a table, and change the one the cursor is in. */
export function TablePanel({ editor }: { editor: Editor }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e?.isActive("table") ?? false });
  const chain = () => editor.chain().focus();
  const num = (v: string, max: number) => Math.min(max, Math.max(1, Math.round(Number(v)) || 1));

  return (
    <div className="space-y-4 pt-1">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">New table</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted">
            Rows
            <input type="number" inputMode="numeric" min={1} max={30} value={rows} onChange={(e) => setRows(num(e.target.value, 30))} className="mt-1 h-10 w-full rounded-md border border-line-strong bg-paper px-2 text-sm text-ink outline-none focus-visible:border-accent" />
          </label>
          <label className="text-xs text-muted">
            Columns
            <input type="number" inputMode="numeric" min={1} max={10} value={cols} onChange={(e) => setCols(num(e.target.value, 10))} className="mt-1 h-10 w-full rounded-md border border-line-strong bg-paper px-2 text-sm text-ink outline-none focus-visible:border-accent" />
          </label>
        </div>
        <button type="button" onClick={() => chain().insertTable({ rows, cols, withHeaderRow: true }).run()} className="h-10 w-full rounded-md bg-accent text-sm font-medium text-paper transition-opacity hover:opacity-90">
          Insert table
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">This table</p>
        {!inTable && <p className="text-xs text-muted">Put the cursor in a table to change its rows and columns.</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().addRowBefore().run()}>Row above</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().addRowAfter().run()}>Row below</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().addColumnBefore().run()}>Column left</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().addColumnAfter().run()}>Column right</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().deleteRow().run()}>Delete row</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().deleteColumn().run()}>Delete column</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().toggleHeaderRow().run()}>Header row</button>
          <button type="button" disabled={!inTable} className={small} onClick={() => chain().mergeOrSplit().run()}>Merge or split cells</button>
        </div>
        <button type="button" disabled={!inTable} className={cn(small, "w-full text-danger")} onClick={() => chain().deleteTable().run()}>Delete table</button>
      </div>
    </div>
  );
}

/** Write the footnote under the cursor, or add a new one. */
export function FootnoteTab({ editor, activeId, onActive, onAdd, onDone }: { editor: Editor; activeId: string | null; onActive: (id: string | null) => void; onAdd: () => void; onDone: () => void }) {
  const list = collectFootnotes(editor.state.doc);
  // Re-read as the note changes.
  useEditorState({ editor, selector: ({ editor: e }) => e?.state.doc.content.size ?? 0 });
  return (
    <div className="space-y-3 pt-1">
      <Action icon={Asterisk} label="Add footnote" hint="At the cursor" onClick={onAdd} />
      {activeId && <FootnotePanel editor={editor} id={activeId} onDone={() => { onActive(null); onDone(); }} />}
      {list.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">In this note</p>
          <ul className="space-y-1">
            {list.map((f, i) => (
              <li key={f.id}>
                <button type="button" onClick={() => onActive(f.id)} className={cn("w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover", f.id === activeId && "bg-accent-soft text-accent")}>
                  <span className="tabular-nums text-muted">{i + 1}.</span> {f.text || "Empty footnote"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!list.length && !activeId && <p className="text-xs text-muted">No footnotes yet. Put the cursor where the note should go and tap Add footnote.</p>}
    </div>
  );
}

const EXPORT_ICONS: Record<ExportFormat, LucideIcon> = { pdf: Printer, md: FileText, txt: FileText, html: Globe };

/** Save this note as a file. */
export function ExportPanel({ onExport }: { onExport: (format: ExportFormat) => void }) {
  return (
    <div className="space-y-2 pt-1">
      {EXPORT_FORMATS.map((f) => (
        <Action key={f.id} icon={EXPORT_ICONS[f.id]} label={f.label} onClick={() => onExport(f.id)} />
      ))}
      <p className="flex items-start gap-2 pt-1 text-xs text-muted">
        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        PDF opens your device’s print window: choose “Save as PDF”. To save every note at once, use Download backup in the profile menu.
      </p>
    </div>
  );
}
