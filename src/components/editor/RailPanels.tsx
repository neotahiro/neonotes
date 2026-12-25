"use client";
import { useDeferredValue, useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Asterisk, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Code2, Download, FileSymlink, FileText, Globe, ImagePlus, LayoutTemplate, Minus, Printer, Quote, Table as TableIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/export/exportNote";
import type { NoteRef } from "@/lib/editor/noteLinks";
import { evenColumns, hasColumnWidths } from "@/lib/editor/tableResizeExtension";
import { collectFootnotes } from "@/lib/editor/annotations";
import { foldAll, foldInfo, sameFoldInfo, toggleFold } from "@/lib/editor/foldExtension";
import { FootnotePanel } from "./FootnotePanel";
import { NoteLinkPicker } from "./NoteLinkPicker";
import { getVariant, parseWords, setVariant } from "@/lib/spell/service";
import { analyze, formatMinutes, READING_WPM, SPEAKING_WPM } from "@/lib/stats/stats";
import { collectHeadings, currentHeading, indentSteps, sameHeadings, type OutlineNodeLike } from "@/lib/editor/outline";

const big = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors disabled:opacity-40";

function Action({ icon: Icon, label, hint, onClick, disabled, active }: { icon: LucideIcon; label: string; hint?: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={active} className={cn(big, active ? "bg-accent-soft text-accent" : "hover:bg-hover")}>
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

const small = "h-10 rounded-md px-2 text-sm transition-colors hover:bg-hover disabled:opacity-40";

/** Make a table, and change the one the cursor is in. */
export function TablePanel({ editor }: { editor: Editor }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e?.isActive("table") ?? false });
  const sized = useEditorState({ editor, selector: ({ editor: e }) => (e ? hasColumnWidths(e) : false) });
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
        <button type="button" disabled={!sized} className={cn(small, "w-full")} onClick={() => evenColumns(editor)}>Even columns</button>
        <p className="text-xs text-muted">Drag the line between two columns to resize them. On a phone, tap in the table first.</p>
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

const EXPORT_ICONS: Record<ExportFormat, LucideIcon> = { docx: FileText, pdf: Printer, md: FileText, txt: FileText, html: Globe };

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

/** Spelling: the on/off switch, the misspelled words in this note, and your own words. */
export function SpellTab({ enabled, ready, errors, personal, onEnabled, onJump, onPersonal }: {
  enabled: boolean;
  ready: boolean;
  errors: { from: number; to: number; word: string }[];
  personal: string[];
  onEnabled: (on: boolean) => void;
  onJump: (error: { from: number; to: number; word: string }) => void;
  onPersonal: (words: string[]) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const unique = errors.filter((e, i) => errors.findIndex((x) => x.word.toLowerCase() === e.word.toLowerCase()) === i);
  const commit = () => {
    if (draft !== null) onPersonal(parseWords(draft));
    setDraft(null);
  };
  return (
    <div className="space-y-4 pt-1">
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-hover">
        <span>
          <span className="block font-medium">Check spelling</span>
          <span className="block text-xs text-muted">English</span>
        </span>
        <input type="checkbox" role="switch" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
      </label>
      {enabled && (
        <section>
          <h3 id="spelling-choice" className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted">Spelling</h3>
          <div role="group" aria-labelledby="spelling-choice" className="flex gap-1 px-3">
            {([["us", "US"], ["gb", "British"], ["both", "Both"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={getVariant() === value} onClick={() => setVariant(value)}
                className={cn("flex-1 rounded-md border border-line px-2 py-1.5 text-sm hover:bg-hover", getVariant() === value && "border-accent bg-accent-soft font-medium text-accent")}>
                {label}
              </button>
            ))}
          </div>
        </section>
      )}
      {enabled && (
        <section>
          <h3 className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted">In this note</h3>
          {!ready ? (
            <p className="px-3 text-sm text-muted">Loading the dictionary…</p>
          ) : unique.length === 0 ? (
            <p className="px-3 text-sm text-muted">No spelling mistakes found.</p>
          ) : (
            <ul>
              {unique.map((e) => (
                <li key={e.word.toLowerCase()}>
                  <button type="button" onClick={() => onJump(e)} className="flex w-full items-center rounded-lg px-3 py-1.5 text-left text-sm hover:bg-hover">
                    {e.word}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section>
        <h3 className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted">My words</h3>
        <textarea
          value={draft ?? personal.join("\n")}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          rows={6}
          spellCheck={false}
          aria-label="My words, one per line"
          placeholder="One word per line"
          className="w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm"
        />
        <p className="px-3 pt-1 text-xs text-muted">Your words are saved with your Google Drive notes, so they follow you to your other devices.</p>
      </section>
    </div>
  );
}

/** The note's headings. Click one to jump to that section. */
export function OutlineTab({ editor, onJumped }: { editor: Editor; onJumped: () => void }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? collectHeadings(e.state.doc as unknown as OutlineNodeLike) : []),
    equalityFn: (a, b) => !!a && !!b && sameHeadings(a, b),
  });
  const caret = useEditorState({ editor, selector: ({ editor: e }) => e?.state.selection.from ?? 0 });
  const folds = useEditorState({ editor, selector: ({ editor: e }) => (e ? foldInfo(e) : []), equalityFn: (a, b) => !!a && !!b && sameFoldInfo(a, b) }) ?? [];
  const foldAt = new Map(folds.map((f) => [f.pos, f]));
  const anyFolded = folds.some((f) => f.folded);
  const here = currentHeading(headings, caret);
  const steps = indentSteps(headings);

  const jump = (pos: number) => {
    const touch = window.matchMedia("(hover: none)").matches;
    // On a phone the keyboard stays down; on a computer the cursor goes into the heading.
    const chain = editor.chain().setTextSelection(pos + 1);
    (touch ? chain : chain.focus()).run();
    const dom = editor.view.nodeDOM(pos);
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
    onJumped();
  };

  if (!headings.length) {
    return (
      <p className="px-1 pt-2 text-sm text-muted">
        No headings yet. Add one from the Format tool, or type # and a space at the start of a line, then the outline will fill in.
      </p>
    );
  }
  return (
    <nav aria-label="Outline" className="pt-1">
      {folds.length > 0 && (
        <div className="flex gap-1.5 px-1 pb-2">
          <button type="button" onClick={() => foldAll(editor, "fold")} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-xs text-muted hover:bg-hover hover:text-ink">
            <ChevronsDownUp className="h-3.5 w-3.5" strokeWidth={1.75} /> Fold all
          </button>
          <button type="button" disabled={!anyFolded} onClick={() => foldAll(editor, "unfold")} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-xs text-muted hover:bg-hover hover:text-ink disabled:opacity-40">
            <ChevronsUpDown className="h-3.5 w-3.5" strokeWidth={1.75} /> Unfold all
          </button>
        </div>
      )}
      <ul>
        {headings.map((h, i) => {
          const fold = foldAt.get(h.pos);
          return (
            <li key={`${h.pos}`} className="flex items-stretch">
              <button
                type="button"
                onClick={() => jump(h.pos)}
                aria-current={i === here ? "location" : undefined}
                style={{ paddingLeft: 8 + steps[i] * 14 }}
                className={cn(
                  "flex min-h-8 min-w-0 flex-1 items-center rounded-lg py-1.5 pr-2 text-left text-sm transition-colors [@media(hover:none)]:min-h-10",
                  i === here ? "bg-accent-soft text-accent" : "hover:bg-hover",
                  h.level === 1 ? "font-semibold" : h.level === 2 ? "font-medium" : "",
                )}
              >
                <span className="line-clamp-2">{h.text}</span>
              </button>
              {fold && (
                <button
                  type="button"
                  aria-label={fold.folded ? `Unfold ${h.text}` : `Fold ${h.text}`}
                  aria-expanded={!fold.folded}
                  onClick={() => toggleFold(editor, fold.key)}
                  className="flex w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink [@media(hover:none)]:w-10"
                >
                  {fold.folded ? <ChevronRight className="h-4 w-4" strokeWidth={1.75} /> : <ChevronDown className="h-4 w-4" strokeWidth={1.75} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Templates: save this note as a template, or start a new note from one. */
export function TemplatesTab({ defaultName, onSave, onNew }: { defaultName: string; onSave: (name: string) => string; onNew: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const value = name ?? defaultName;
  return (
    <div className="space-y-4 pt-1">
      <Action icon={LayoutTemplate} label="New note from a template" hint="Journal, meeting, APA paper and more" onClick={onNew} />
      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Save this note as a template</p>
        <input
          value={value}
          onChange={(e) => { setName(e.target.value); setMessage(""); }}
          aria-label="Template name"
          maxLength={80}
          className="h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm"
        />
        <button
          type="button"
          onClick={() => setMessage(onSave(value))}
          className="h-9 w-full rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90"
        >
          Save as template
        </button>
        {message && <p role="status" className="text-xs text-muted">{message}</p>}
        <p className="text-xs text-muted">Comments and the word goal are left out of the template. Your templates are notes in a folder called “Templates”.</p>
      </section>
    </div>
  );
}

/** Numbers about the note, or about the selected text while some is selected. */
export function StatsTab({ editor }: { editor: Editor }) {
  const texts = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return { all: "", selected: "" };
      const { from, to, empty } = e.state.selection;
      return {
        all: e.state.doc.textBetween(0, e.state.doc.content.size, "\n", " "),
        selected: empty ? "" : e.state.doc.textBetween(from, to, "\n", " "),
      };
    },
    equalityFn: (a, b) => !!a && !!b && a.all === b.all && a.selected === b.selected,
  });
  const selecting = !!texts && texts.selected.trim().length > 0;
  // Long notes: work a moment behind the typing instead of on every key.
  const source = useDeferredValue(selecting ? texts.selected : texts?.all ?? "");
  const s = useMemo(() => analyze(source), [source]);
  const top = s.topWords[0]?.count ?? 1;
  const row = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
  const n = (v: number) => v.toLocaleString("en-US");

  return (
    <div className="space-y-4 pt-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{selecting ? "Selected text" : "Whole note"}</p>
      <div className="grid grid-cols-2 gap-2">
        {[["Words", s.words], ["Characters", s.characters]].map(([label, value]) => (
          <div key={label as string} className="rounded-lg border border-line px-3 py-2.5">
            <p className="text-xl font-semibold tabular-nums">{n(value as number)}</p>
            <p className="text-xs text-muted">{label}</p>
          </div>
        ))}
      </div>
      <dl className="divide-y divide-line">
        {row("Characters, no spaces", n(s.charactersNoSpaces))}
        {row("Sentences", n(s.sentences))}
        {row("Paragraphs", n(s.paragraphs))}
        {row("Average sentence", s.sentences ? `${s.avgSentence} words` : "–")}
        {row("Reading time", formatMinutes(s.readingMinutes))}
        {row("Speaking time", formatMinutes(s.speakingMinutes))}
        {s.readability && row("Readability", `${s.readability.score} · ${s.readability.label}`)}
      </dl>
      {s.readability && <p className="text-xs text-muted">Readability is the Flesch score for English: higher is easier to read. Headings and list items count as sentences.</p>}
      <section>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Most used words</p>
        {s.topWords.length ? (
          <ul className="space-y-1">
            {s.topWords.map((t) => (
              <li key={t.word} className="relative flex items-center justify-between overflow-hidden rounded-md px-2 py-1 text-sm">
                <span aria-hidden className="absolute inset-y-0 left-0 bg-accent-soft" style={{ width: `${Math.max(8, (t.count / top) * 100)}%` }} />
                <span className="relative min-w-0 truncate">{t.word}</span>
                <span className="relative tabular-nums text-muted">{t.count}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">Words used at least twice show up here. Common words like “the” are skipped (English only).</p>
        )}
      </section>
      <p className="text-xs text-muted">Reading time assumes {READING_WPM} words a minute, speaking time {SPEAKING_WPM}.</p>
    </div>
  );
}
