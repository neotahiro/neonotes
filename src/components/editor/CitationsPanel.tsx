"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useCitations } from "@/hooks/useCitations";
import { citedIds, changeSelectedCitation, hasReferenceList, insertCitation, jumpToCitation, insertReferenceList, removeSelectedCitation, selectedCitation, syncCitations } from "@/lib/editor/citationSync";
import { citationLabel, labelText, type CiteOptions } from "@/lib/citations/inText";
import { buildReferences, checkSource, formatEntry, FULL_DATE, MONTHS, referencesHtml, yearSuffixes, type Entry } from "@/lib/citations/apa";
import { deleteSource, putSource, type CitationStatus } from "@/lib/citations/citationStore";
import { sentenceCase, type Candidate } from "@/lib/citations/lookup";
import { lookupSource } from "@/lib/citations/lookupClient";
import { authorsToText, blankSource, liveSources, parseAuthors, SOURCE_TYPES, type Source, type SourceType } from "@/lib/citations/source";
import { cn, uid } from "@/lib/utils";

interface Props {
  editor: Editor;
  /** Changes each time a citation in the note is clicked, so the panel can take you to its source again. */
  focusToken: number;
  /** Called after the panel moved you into the text (on a phone the panel then closes). */
  onJumped?: () => void;
}

type FieldName = "authors" | "date" | "title" | "container" | "volume" | "issue" | "pages" | "edition" | "editors" | "publisher" | "site" | "number" | "abbr" | "doi" | "url" | "retrieved";

interface TypeInfo {
  label: string;
  hint: string;
  labels: Partial<Record<FieldName, string>>;
  fields: FieldName[];
}

const TYPES: Record<SourceType, TypeInfo> = {
  journal: {
    label: "Journal article", hint: "An article in a scholarly journal.",
    labels: { title: "Article title", container: "Journal name", pages: "Pages or article number" },
    fields: ["authors", "date", "title", "container", "volume", "issue", "pages", "doi", "url"],
  },
  newspaper: {
    label: "Newspaper article", hint: "The Guardian, The New York Times and the like, in print or online.",
    labels: { title: "Article title", container: "Newspaper name", pages: "Pages (print only)" },
    fields: ["authors", "date", "title", "container", "pages", "url"],
  },
  book: {
    label: "Book", hint: "A whole book, printed or e-book.",
    labels: { title: "Book title" },
    fields: ["authors", "date", "title", "edition", "publisher", "doi", "url"],
  },
  chapter: {
    label: "Book chapter", hint: "One chapter in an edited book.",
    labels: { title: "Chapter title", container: "Book title", pages: "Pages of the chapter" },
    fields: ["authors", "date", "title", "container", "editors", "edition", "pages", "publisher", "doi", "url"],
  },
  report: {
    label: "Report", hint: "A report by named authors.",
    labels: { title: "Report title", number: "Report number (optional)" },
    fields: ["authors", "date", "title", "number", "publisher", "doi", "url"],
  },
  agency: {
    label: "Agency or government report", hint: "A report whose author is an organisation (WHO, a ministry, the World Bank).",
    labels: { authors: "Agency or organisation", title: "Report title", number: "Report number (optional)", publisher: "Publisher (leave empty if it is the same as the author)" },
    fields: ["authors", "date", "title", "number", "publisher", "url", "doi"],
  },
  website: {
    label: "Website page", hint: "A page on a website, such as an organisation’s page.",
    labels: { title: "Page title", site: "Website name" },
    fields: ["authors", "date", "title", "site", "url", "retrieved"],
  },
  news: {
    label: "News website article", hint: "An article on a news site such as BBC News or Al Jazeera.",
    labels: { title: "Article title", site: "News site name" },
    fields: ["authors", "date", "title", "site", "url", "retrieved"],
  },
};

const DEFAULT_LABELS: Record<FieldName, string> = {
  authors: "Authors", date: "Date", title: "Title", container: "Container", volume: "Volume", issue: "Issue", pages: "Pages", edition: "Edition",
  editors: "Editors of the book", publisher: "Publisher", site: "Website name", number: "Report number", abbr: "Short name of the organisation (optional)", doi: "DOI", url: "Web address (URL)", retrieved: "Retrieved on (only for pages that change)",
};

const input = "h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm outline-none focus-visible:border-accent";
const label = "block text-xs font-semibold uppercase tracking-wide text-muted";

/** The sources chosen for the next reference list, kept while the panel is closed and opened again. */
let chosen = new Set<string>();

/** A finished entry with its italics. */
function EntryText({ entry }: { entry: Entry }) {
  return (
    <>
      {entry.map((r, n) => (r.italic ? <em key={n}>{r.text}</em> : <span key={n} className={r.link ? "break-all" : undefined}>{r.text}</span>))}
    </>
  );
}

const STATUS_TEXT: Record<CitationStatus, string> = {
  local: "Saved on this device.",
  syncing: "Syncing with Google Drive…",
  synced: "Saved on this device and in Google Drive.",
  offline: "Saved on this device. It will go to Google Drive when you are online.",
  signin: "Saved on this device. Sign in again to sync with Google Drive.",
};

/** How the next citation is written; kept while the panel is closed and opened again. */
let citeOptions: CiteOptions = { mode: "paren", locator: "", prefix: "", possessive: false };

/** What a citation of one source would read like, for the button hints. */
function citationLabelPreview(s: Source, mode: "paren" | "narr" | "year", possessive = false): string {
  return labelText(citationLabel([s], yearSuffixes([s]), { mode, locator: "", prefix: "", possessive }));
}

const seg = "h-8 flex-1 rounded-md px-1 text-xs transition-colors";

/** How a citation is written: (Smith, 2021) or Smith (2021), the page, and words before it. */
function CiteControls({ value, onChange, showMode = true }: { value: CiteOptions; onChange: (patch: Partial<CiteOptions>) => void; showMode?: boolean }) {
  return (
    <div className="space-y-2">
      {showMode && (
        <div role="group" aria-label="How the citation is written" className="flex gap-1 rounded-lg bg-raised p-1">
          <button type="button" aria-pressed={value.mode === "paren"} onClick={() => onChange({ mode: "paren" })} className={cn(seg, value.mode === "paren" ? "bg-paper font-medium shadow-sm" : "text-muted hover:text-ink")}>(Smith, 2021)</button>
          <button type="button" aria-pressed={value.mode === "narr"} onClick={() => onChange({ mode: "narr" })} className={cn(seg, value.mode === "narr" ? "bg-paper font-medium shadow-sm" : "text-muted hover:text-ink")}>Smith (2021)</button>
          <button type="button" aria-pressed={value.mode === "year"} onClick={() => onChange({ mode: "year" })} className={cn(seg, value.mode === "year" ? "bg-paper font-medium shadow-sm" : "text-muted hover:text-ink")}>(2021)</button>
        </div>
      )}
      {(!showMode || value.mode === "narr") && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={value.possessive === true} onChange={(e) => onChange({ possessive: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
          Possessive: Smith’s (2021)
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor="cit-locator" className={label}>Page</label>
          <input id="cit-locator" value={value.locator} onChange={(e) => onChange({ locator: e.target.value })} placeholder="15 or 15–17" className={input} />
        </div>
        <div className="space-y-1">
          <label htmlFor="cit-prefix" className={label}>Words before</label>
          <input id="cit-prefix" value={value.prefix} disabled={showMode && value.mode !== "paren"} onChange={(e) => onChange({ prefix: e.target.value })} placeholder="see, e.g.," className={cn(input, "disabled:opacity-50")} />
        </div>
      </div>
    </div>
  );
}

/** Citations: your sources in APA 7, in-text citations, and a reference list that keeps itself up to date. */
export function CitationsTab({ editor, focusToken, onJumped }: Props) {
  const { library, status } = useCitations();
  const [draft, setDraft] = useState<{ source: Source; authors: string; editors: string; fresh: boolean } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(chosen);
  const [find, setFind] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [opts, setOpts] = useState<CiteOptions>(citeOptions);
  const [, setTick] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Follow the note: which sources it cites, and which citation is selected.
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    editor.on("update", bump);
    editor.on("selectionUpdate", bump);
    return () => { editor.off("update", bump); editor.off("selectionUpdate", bump); };
  }, [editor]);

  const sources = useMemo(() => liveSources(library), [library]);
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter((s) => `${s.title} ${s.authors.map((a) => a.family).join(" ")} ${s.year} ${s.container}`.toLowerCase().includes(q));
  }, [sources, find]);

  const setChosen = (next: Set<string>) => { chosen = next; setPicked(next); setMessage(""); };
  const picks = sources.filter((s) => picked.has(s.id));
  const cited = new Set(citedIds(editor));
  const selected = selectedCitation(editor);
  const hasList = hasReferenceList(editor);
  const activeIds = new Set(selected?.ids ?? []);
  const selectedKey = selected ? `${selected.pos}:${selected.ids.join(",")}` : "";

  // Clicking a citation in the note brings its source into view here (and clears the search so it can be seen).
  useEffect(() => {
    if (!selectedKey || draft) return;
    setFind("");
    const first = selectedKey.slice(selectedKey.indexOf(":") + 1).split(",")[0];
    const t = setTimeout(() => {
      listRef.current?.querySelector(`[data-source-id="${first}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    }, 50);
    return () => clearTimeout(t);
  }, [selectedKey, focusToken]);

  const startNew = () => { setMessage(""); setDraft({ source: blankSource(`${uid()}${uid()}`, "journal", Date.now()), authors: "", editors: "", fresh: true }); };
  const startEdit = (s: Source) => { setMessage(""); setDraft({ source: s, authors: authorsToText(s.authors), editors: authorsToText(s.editors), fresh: false }); };

  if (draft) {
    return (
      <SourceForm
        draft={draft}
        onChange={setDraft}
        onCancel={() => setDraft(null)}
        onSave={(s) => {
          putSource(s);
          if (draft.fresh) setChosen(new Set([...picked, s.id]));
          setDraft(null);
        }}
      />
    );
  }

  const changeNext = (patch: Partial<CiteOptions>) => { citeOptions = { ...citeOptions, ...patch }; setOpts(citeOptions); };
  const cite = (list: Source[], mode: "paren" | "narr" | "year" = "paren") => {
    insertCitation(editor, list, { ...opts, mode });
    syncCitations(editor, library);
    setMessage(list.length === 1 ? "Citation added at the cursor." : `Citation of ${list.length} sources added at the cursor.`);
  };
  const addList = () => {
    insertReferenceList(editor);
    syncCitations(editor, library);
    setMessage("Reference list added at the cursor. It updates itself as you cite.");
  };
  const addPlainList = () => {
    editor.chain().focus().insertContent(referencesHtml(buildReferences(picks))).run();
    setMessage(`Plain reference list with ${picks.length} source${picks.length === 1 ? "" : "s"} added at the cursor.`);
  };

  return (
    <div className="space-y-3 pt-1">
      {selected && (
        <section aria-label="Selected citation" className="space-y-2 rounded-lg border border-accent bg-accent-soft p-2.5">
          <p className="text-sm font-medium">Selected citation</p>
          <CiteControls value={selected.options} onChange={(patch) => changeSelectedCitation(editor, library, patch)} />
          {selected.ids.length > 1 && <p className="text-xs text-muted">A page applies to a citation of one source.</p>}
          <button type="button" onClick={() => removeSelectedCitation(editor)} className="h-8 rounded-md px-2.5 text-sm text-danger hover:bg-hover">Remove this citation</button>
        </section>
      )}

      <button type="button" onClick={startNew} className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90">
        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden /> Add a source
      </button>

      {sources.length === 0 ? (
        <p className="text-sm text-muted">
          Your library is empty. Add a journal article, book, report or web page and its APA 7 reference is made for you. Your library is shared by all your notes.
        </p>
      ) : (
        <>
          {!selected && (
            <section aria-label="Page and words before the next citation" className="space-y-1.5">
              <p className={label}>Next citation</p>
              <CiteControls value={opts} onChange={changeNext} showMode={false} />
              <p className="text-xs text-muted">“Cite” writes (Smith, 2021). “Narrative” writes Smith (2021) inside a sentence. “Year” writes only (2021), for when you name the author yourself: Smith’s model (2021).</p>
            </section>
          )}
          {sources.length > 6 && (
            <input value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search your sources" placeholder="Search your sources" className={input} />
          )}
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{cited.size ? `${cited.size} cited in this note` : "Nothing cited in this note yet"}</span>
            <span className="flex gap-3">
              <button type="button" onClick={() => setChosen(new Set(sources.map((s) => s.id)))} className="underline-offset-2 hover:underline">Tick all</button>
              <button type="button" onClick={() => setChosen(new Set())} className="underline-offset-2 hover:underline">None</button>
            </span>
          </div>
          <ul ref={listRef} className="space-y-1.5">
            {shown.map((s) => {
              const on = picked.has(s.id);
              const here = activeIds.has(s.id);
              return (
                <li key={s.id} data-source-id={s.id} className={cn("rounded-lg border p-2", on ? "bg-accent-soft" : "", here || on ? "border-accent" : "border-line", here && "ring-2 ring-accent")}>
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={`Tick to cite together: ${s.title}`}
                      onChange={() => { const n = new Set(picked); if (on) n.delete(s.id); else n.add(s.id); setChosen(n); }}
                      className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <p className="min-w-0 flex-1 text-sm leading-snug [overflow-wrap:anywhere]"><EntryText entry={formatEntry(s)} /></p>
                  </div>
                  {removing === s.id ? (
                    <div className="mt-2 flex items-center justify-end gap-2 text-sm">
                      <span className="mr-auto text-muted">Remove from your library?</span>
                      <button type="button" onClick={() => { deleteSource(s.id); const n = new Set(picked); n.delete(s.id); setChosen(n); setRemoving(null); }} className="h-8 rounded-md px-2.5 text-danger hover:bg-hover">Remove</button>
                      <button type="button" onClick={() => setRemoving(null)} className="h-8 rounded-md px-2.5 hover:bg-hover">Keep</button>
                    </div>
                  ) : (
                    <div className="mt-1 space-y-1 pl-6">
                      <p className="text-xs text-muted">
                        {TYPES[s.type].label}
                        {cited.has(s.id) && (
                          <>
                            {" · "}
                            <button
                              type="button"
                              onClick={() => { if (jumpToCitation(editor, s.id)) onJumped?.(); }}
                              className="text-accent underline-offset-2 hover:underline"
                              aria-label={`Go to the citation of: ${s.title}`}
                            >
                              cited here, go to it
                            </button>
                          </>
                        )}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="flex gap-1">
                          <button type="button" title={`Writes ${citationLabelPreview(s, "paren")}`} aria-label={`Cite: ${s.title}`} onClick={() => cite([s], "paren")} className="h-7 rounded-md bg-accent px-2 text-xs font-medium text-paper hover:opacity-90">Cite</button>
                          <button type="button" title={`Writes ${citationLabelPreview(s, "narr", opts.possessive === true)}`} aria-label={`Cite in a sentence: ${s.title}`} onClick={() => cite([s], "narr")} className="h-7 rounded-md border border-line px-2 text-xs font-medium hover:bg-hover">Narrative</button>
                          <button type="button" title={`Writes ${citationLabelPreview(s, "year")}`} aria-label={`Cite the year only: ${s.title}`} onClick={() => cite([s], "year")} className="h-7 rounded-md border border-line px-2 text-xs font-medium hover:bg-hover">Year</button>
                        </span>
                        <span className="flex">
                          <button type="button" aria-label={`Edit: ${s.title}`} onClick={() => startEdit(s)} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink"><Pencil className="h-4 w-4" strokeWidth={1.75} /></button>
                          <button type="button" aria-label={`Remove: ${s.title}`} onClick={() => setRemoving(s.id)} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-danger"><Trash2 className="h-4 w-4" strokeWidth={1.75} /></button>
                        </span>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {shown.length === 0 && <li className="text-sm text-muted">No source matches.</li>}
          </ul>

          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex gap-2">
              <button type="button" disabled={picks.length === 0} onClick={() => cite(picks, "paren")} className="h-9 flex-1 rounded-lg border border-line px-2 text-sm hover:bg-hover disabled:opacity-40">
                Cite ticked{picks.length ? ` (${picks.length})` : ""}
              </button>
              <button type="button" disabled={picks.length === 0} onClick={() => cite(picks, "narr")} className="h-9 flex-1 rounded-lg border border-line px-2 text-sm hover:bg-hover disabled:opacity-40">
                Narrative
              </button>
            </div>
            {hasList ? (
              <p className="text-xs text-muted">This note has a reference list. It shows the sources you cite and updates itself.</p>
            ) : (
              <button type="button" onClick={addList} className="h-9 w-full rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90">
                Insert reference list
              </button>
            )}
            <p className="text-xs text-muted">Both go where the cursor is, so click in the note first. Click a citation in the note to change it.</p>
            <button type="button" disabled={picks.length === 0} onClick={addPlainList} className="text-xs text-muted underline-offset-2 hover:underline disabled:opacity-40">
              Or insert the ticked sources as a plain list that does not update
            </button>
            {message && <p role="status" className="text-xs">{message}</p>}
          </div>
        </>
      )}
      <p className="text-xs text-muted">{STATUS_TEXT[status]}</p>
    </div>
  );
}

function Field({ name, id, type, info, source, set }: { name: Exclude<FieldName, "authors" | "editors" | "date">; id: string; type: SourceType; info: TypeInfo; source: Source; set: (patch: Partial<Source>) => void }) {
  const text = info.labels[name] ?? DEFAULT_LABELS[name];
  const hints: Partial<Record<FieldName, string>> = {
    title: "Sentence case: capital letter only on the first word and names.",
    doi: "e.g. 10.1234/abcd or a doi.org link.",
    abbr: "e.g. WHO. The text then says World Health Organization [WHO] the first time and just WHO after that.",
    edition: "e.g. 2 or 2nd. Leave empty for a first edition.",
    pages: type === "journal" ? "e.g. 123–145" : undefined,
  };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={label}>{text}</label>
      <input
        id={id}
        type={name === "retrieved" ? "date" : "text"}
        value={source[name]}
        onChange={(e) => set({ [name]: e.target.value } as Partial<Source>)}
        inputMode={name === "url" ? "url" : undefined}
        autoCapitalize="off"
        spellCheck={name === "title" || name === "container" || name === "publisher" || name === "site"}
        className={input}
      />
      {hints[name] && <p className="text-xs text-muted">{hints[name]}</p>}
    </div>
  );
}

function SourceForm({ draft, onChange, onCancel, onSave }: {
  draft: { source: Source; authors: string; editors: string; fresh: boolean };
  onChange: (d: { source: Source; authors: string; editors: string; fresh: boolean }) => void;
  onCancel: () => void;
  onSave: (s: Source) => void;
}) {
  const { source, fresh } = draft;
  const info = TYPES[source.type];
  const has = (f: FieldName) => info.fields.includes(f);
  const set = (patch: Partial<Source>) => onChange({ ...draft, source: { ...source, ...patch } });
  const withEditors = info.fields.includes("editors");
  const built = useMemo<Source>(
    () => ({ ...source, authors: parseAuthors(draft.authors), editors: withEditors ? parseAuthors(draft.editors) : [] }),
    [source, draft.authors, draft.editors, withEditors],
  );
  const warnings = checkSource(built);
  const preview = built.title.trim() ? formatEntry(built) : null;
  const fullDate = FULL_DATE.includes(source.type);

  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);

  const run = async (q: string) => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError("");
    setCandidates([]);
    const res = await lookupSource(q);
    setBusy(false);
    if (!res.ok) { setError(res.error); setNotes([]); return; }
    if (res.kind === "candidates") { setCandidates(res.candidates); setNotes([]); return; }
    const next: Source = { ...blankSource(source.id, res.patch.type ?? source.type, source.t), ...res.patch, id: source.id };
    onChange({ ...draft, source: next, authors: authorsToText(next.authors), editors: authorsToText(next.editors) });
    setNotes(res.notes);
    setQuery("");
  };

  return (
    <div className="space-y-3 pt-1">
      <p className="text-sm font-medium">{fresh ? "New source" : "Edit source"}</p>

      {fresh && (
        <section aria-label="Fill in automatically" className="space-y-2 rounded-lg border border-line p-2.5">
          <label htmlFor="cit-lookup" className={label}>Fill in automatically</label>
          <div className="flex gap-2">
            <input
              id="cit-lookup"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void run(query); } }}
              placeholder="DOI, web address, ISBN or title"
              autoCapitalize="off"
              autoCorrect="off"
              className={cn(input, "min-w-0 flex-1")}
            />
            <button type="button" disabled={busy || !query.trim()} onClick={() => void run(query)} aria-label="Look up" className="flex h-9 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-paper transition-opacity hover:opacity-90 disabled:opacity-40">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" strokeWidth={2} aria-hidden />}
            </button>
          </div>
          <p className="text-xs text-muted">Paste a DOI, a link, an ISBN or a title. You can still change everything below.</p>
          {error && <p role="alert" className="text-xs">{error}</p>}
          {candidates.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-muted">Pick the right one:</p>
              <ul className="space-y-1">
                {candidates.map((c) => (
                  <li key={c.doi}>
                    <button type="button" disabled={busy} onClick={() => void run(c.doi)} className="w-full rounded-md border border-line px-2 py-1.5 text-left text-sm hover:bg-hover disabled:opacity-50">
                      <span className="block [overflow-wrap:anywhere]">{c.title}</span>
                      <span className="block text-xs text-muted [overflow-wrap:anywhere]">{[c.authors, c.year, c.container].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {notes.length > 0 && (
            <ul role="status" className="list-disc space-y-1 pl-4 text-xs text-muted">
              {notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
        </section>
      )}

      <div className="space-y-1">
        <label htmlFor="cit-type" className={label}>Kind of source</label>
        <select id="cit-type" value={source.type} onChange={(e) => set({ type: e.target.value as SourceType })} className={input}>
          {SOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPES[t].label}</option>)}
        </select>
        <p className="text-xs text-muted">{info.hint}</p>
      </div>

      <section aria-label="This is how it will look" className="rounded-lg border border-line bg-raised p-2.5">
        <p className={cn(label, "pb-1")}>How it will look</p>
        <p className="text-sm leading-snug [overflow-wrap:anywhere]">{preview ? <EntryText entry={preview} /> : <span className="text-muted">Fill in the form and it appears here.</span>}</p>
      </section>

      {has("authors") && (
        <div className="space-y-1">
          <label htmlFor="cit-authors" className={label}>{info.labels.authors ?? "Authors"}</label>
          <textarea
            id="cit-authors"
            rows={3}
            value={draft.authors}
            onChange={(e) => onChange({ ...draft, authors: e.target.value })}
            placeholder={source.type === "agency" ? "World Health Organization" : "Smith, Jane A.\nLee, Kim"}
            className="w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus-visible:border-accent"
          />
          <p className="text-xs text-muted">
            {source.type === "agency" ? "Type the organisation’s name." : "One per line: Family, Given. An organisation is just its name, with no comma. No author? Leave empty."}
          </p>
        </div>
      )}

      {has("date") && (
        <div className="space-y-1">
          <p className={label}>{fullDate ? "Date" : "Year"}</p>
          <div className={cn("grid gap-2", fullDate ? "grid-cols-[1fr_1.4fr_0.8fr]" : "grid-cols-1")}>
            <input aria-label="Year" inputMode="numeric" placeholder="Year" value={source.year} onChange={(e) => set({ year: e.target.value })} className={input} />
            {fullDate && (
              <>
                <select aria-label="Month" value={source.month} onChange={(e) => set({ month: e.target.value, day: e.target.value ? source.day : "" })} className={input}>
                  <option value="">Month</option>
                  {MONTHS.map((m, n) => <option key={m} value={String(n + 1)}>{m}</option>)}
                </select>
                <input aria-label="Day" inputMode="numeric" placeholder="Day" value={source.day} disabled={!source.month} onChange={(e) => set({ day: e.target.value })} className={cn(input, "disabled:opacity-50")} />
              </>
            )}
          </div>
          <p className="text-xs text-muted">No date? Leave the year empty and it shows as n.d. Write “in press” for a work not yet published.</p>
        </div>
      )}

      {has("title") && <Field name="title" id="cit-title" type={source.type} info={info} source={source} set={set} />}
      {has("title") && source.title.trim() && sentenceCase(source.title) !== source.title && (
        <button type="button" onClick={() => set({ title: sentenceCase(source.title) })} className="-mt-1 text-xs text-accent underline-offset-2 hover:underline">
          Change the title to sentence case (then check names and places)
        </button>
      )}
      {has("container") && <Field name="container" id="cit-container" type={source.type} info={info} source={source} set={set} />}
      {has("editors") && (
        <div className="space-y-1">
          <label htmlFor="cit-editors" className={label}>{DEFAULT_LABELS.editors}</label>
          <textarea
            id="cit-editors"
            rows={2}
            value={draft.editors}
            onChange={(e) => onChange({ ...draft, editors: e.target.value })}
            placeholder={"Jones, Alan B.\nPatel, Rina"}
            className="w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus-visible:border-accent"
          />
          <p className="text-xs text-muted">One per line: Family, Given.</p>
        </div>
      )}
      {(has("volume") || has("issue")) && (
        <div className="grid grid-cols-2 gap-2">
          <Field name="volume" id="cit-volume" type={source.type} info={info} source={source} set={set} />
          <Field name="issue" id="cit-issue" type={source.type} info={info} source={source} set={set} />
        </div>
      )}
      {has("edition") && <Field name="edition" id="cit-edition" type={source.type} info={info} source={source} set={set} />}
      {has("pages") && <Field name="pages" id="cit-pages" type={source.type} info={info} source={source} set={set} />}
      {has("number") && <Field name="number" id="cit-number" type={source.type} info={info} source={source} set={set} />}
      {built.authors.length === 1 && built.authors[0].org && <Field name="abbr" id="cit-abbr" type={source.type} info={info} source={source} set={set} />}
      {has("publisher") && <Field name="publisher" id="cit-publisher" type={source.type} info={info} source={source} set={set} />}
      {has("site") && <Field name="site" id="cit-site" type={source.type} info={info} source={source} set={set} />}
      {has("doi") && <Field name="doi" id="cit-doi" type={source.type} info={info} source={source} set={set} />}
      {has("url") && <Field name="url" id="cit-url" type={source.type} info={info} source={source} set={set} />}
      {has("retrieved") && <Field name="retrieved" id="cit-retrieved" type={source.type} info={info} source={source} set={set} />}

      {warnings.length > 0 && (
        <section aria-label="Things to check" className="space-y-1 rounded-lg border border-line p-2.5">
          <p className={label}>Worth checking</p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
            {warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </section>
      )}

      <div className="flex gap-2 pb-2">
        <button type="button" onClick={onCancel} className="h-9 flex-1 rounded-lg border border-line text-sm hover:bg-hover">Cancel</button>
        <button type="button" disabled={!built.title.trim()} onClick={() => onSave(built)} className="h-9 flex-[2] rounded-lg bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40">
          Save source
        </button>
      </div>
    </div>
  );
}
