"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import TextStyle from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { ResizableTable } from "@/lib/editor/tableResizeExtension";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { FontSize } from "@/lib/editor/fontSizeExtension";
import { NoteLink } from "@/lib/editor/noteLinkExtension";
import { Footnote } from "@/lib/editor/footnoteExtension";
import { Citation, ReferenceList } from "@/lib/editor/citationExtension";
import { syncCitations, insertCitation } from "@/lib/editor/citationSync";
import { getLibrary, startCitationSync, subscribe as subscribeLibrary } from "@/lib/citations/citationStore";
import { Comment } from "@/lib/editor/commentExtension";
import { DashShortcuts } from "@/lib/editor/dashExtension";
import { SmartTyping } from "@/lib/editor/typographyExtension";
import { Subscript, Superscript } from "@/lib/editor/scriptExtension";
import { SymbolShortcuts } from "@/lib/editor/symbolShortcutsExtension";
import { FindReplace } from "@/lib/editor/findExtension";
import { NoteImage } from "@/lib/editor/noteImageExtension";
import { collectPictures, imageFilesFrom, insertImages } from "@/lib/editor/imageNodes";
import { getImageService } from "@/lib/images/service";
import { ImageViewerContext } from "./imageViewer";
import { ImageLightbox } from "./ImageLightbox";
import { NoteLinkSuggestion, type NoteLinkSuggestState } from "@/lib/editor/noteLinkSuggestion";
import { Indent } from "@/lib/editor/indentExtension";
import { Caption } from "@/lib/editor/captionExtension";
import { SlashMenu, type SlashState } from "@/lib/editor/slashExtension";
import { SlashMenuView } from "./SlashMenuView";
import { SpellCheck, replaceWord, type SpellClick } from "@/lib/editor/spellExtension";
import type { Misspelling } from "@/lib/spell/doc";
import { SpellPopup } from "./SpellPopup";
import { useSpell } from "@/hooks/useSpell";
import { syncNoteLinkLabels, type NoteRef } from "@/lib/editor/noteLinks";
import { NoteLinkMenu } from "./NoteLinkMenu";
import { CiteMenu } from "./CiteMenu";
import { CiteSuggestion, type CiteSuggestState } from "@/lib/editor/citeSuggestion";
import { TagChips } from "./TagChips";
import { createPortal } from "react-dom";
import type { RailTab, RailView } from "./railTabs";
import { FormatPanel } from "./FormatPanel";
import { Folds } from "@/lib/editor/foldExtension";
import { loadFolds, saveFolds } from "@/lib/editor/foldStore";
import { HistoryTab } from "./HistoryPanel";
import { CapsuleTab } from "./CapsulePanel";
import { CitationsTab } from "./CitationsPanel";
import { useVersionCapture } from "@/hooks/useVersionCapture";
import { getHistory } from "@/lib/history/store";
import { bodyOf, lines as noteLines, type Snapshot } from "@/lib/history/history";
import { ExportPanel, FootnoteTab, InsertPanel, OutlineTab, SpellTab, StatsTab, TablePanel, TemplatesTab } from "./RailPanels";
import type { ExportFormat } from "@/lib/export/exportNote";
import { FootnoteList } from "./FootnoteList";
import { CommentsPanel } from "./CommentsPanel";
import { FindBar } from "./FindBar";
import { uid } from "@/lib/utils";
import { Toolbar } from "./Toolbar";
import { countWords } from "@/lib/editor/wordCount";
import { wordsWritten } from "@/lib/stats/activity";
import { recordWords } from "@/lib/stats/recordStore";
import { joinSettings, splitSettings } from "@/lib/editor/noteSettings";
import { applyCovered, makeMargin, makeThreshold } from "@/lib/editor/scrollAvoid";
import { useTypewriter } from "@/hooks/useTypewriter";
import type { Spacing } from "@/lib/editor/spacing";
import { ActiveBlock } from "@/lib/editor/activeBlock";
import { GoalMeter } from "@/components/tools/GoalMeter";
import { useViewSettings, WIDTHS, ZOOMS, type PageWidth, type Zoom } from "@/hooks/useViewSettings";
import { cn } from "@/lib/utils";

// Full class names are written out so Tailwind can find them.
const WIDTH_CLASS: Record<PageWidth, string> = {
  narrow: "max-w-[42rem]",
  wide: "max-w-[60rem]",
  full: "max-w-none",
};
const WIDTH_LABEL: Record<PageWidth, string> = { narrow: "Narrow", wide: "Wide", full: "Full width" };

const selectClass =
  "h-6 rounded border border-line-strong bg-paper px-1 text-xs text-ink outline-none focus-visible:border-accent";

interface EditorProps {
  /** Each time this number changes, the cursor moves into the text. */
  focusSignal: number;
  title: string;
  content: string;
  onTitleChange: (title: string) => void;
  onContentChange: (html: string) => void;
  /** Focus mode hides everything but the writing. */
  focusMode?: boolean;
  /** In focus mode, fade every paragraph except the one you are in. */
  dimOthers?: boolean;
  /** Reports the total word count whenever it changes. */
  onWordCount?: (words: number) => void;
  /** Every note, so this one can link to them. */
  notes?: NoteRef[];
  /** The id of the note being edited. */
  currentId?: string;
  /** Called when a link to another note is clicked. */
  onOpenNote?: (id: string) => void;
  /** Typewriter scrolling: keep the line you are typing at one height on the screen. */
  typewriter?: boolean;
  /** The "/" menu for inserting blocks. On unless switched off. */
  slashMenu?: boolean;
  symbolShortcuts?: boolean;
  /** Saves this note as a file (used by the Export tab of the side panel). */
  onExport?: (format: ExportFormat) => void;
  /** Saves this note as one of your templates; returns a message to show. */
  onSaveTemplate?: (name: string) => string;
  /** Opens the list of templates. */
  onNewFromTemplate?: () => void;
  /** The right-hand side panel (it belongs to the page; the open tool draws itself inside it). */
  railOpen?: boolean;
  railView?: RailView;
  /** Opens the panel on this tool, or closes it with null. */
  onRail?: (tab: RailTab | null) => void;
  /** Opens or closes the panel, remembering the tool it was on. */
  onToggleRail?: () => void;
  railHost?: HTMLElement | null;
  /** Called when a tag under the title is clicked. */
  onTagClick?: (tag: string) => void;
  /** Find and replace: whether the bar is open, how to close it, and a number that changes when Find is asked for again. */
  findOpen?: boolean;
  findSignal?: number;
  onFindClose?: () => void;
}

export function Editor({ focusSignal, title, content, onTitleChange, onContentChange, focusMode = false, dimOthers = false, onWordCount, notes = [], currentId, onOpenNote, onTagClick, typewriter = false, slashMenu = true, symbolShortcuts = false, onExport, onSaveTemplate, onNewFromTemplate, railOpen = false, railView = "menu", onRail, onToggleRail, railHost = null, findOpen = false, findSignal = 0, onFindClose }: EditorProps) {
  // The note's settings (spacing, word goal) are saved at the start of its text; split them off before the editor sees the text.
  const [initial] = useState(() => splitSettings(content));
  const settings = splitSettings(content).settings;
  const { spacing, goal, tags } = settings;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const versions = useVersionCapture(currentId, content);

  // Links between notes: the "[[" menu, the toolbar panel, and keeping link titles current.
  // How much of the bottom of the writing area is hidden under the toolbar. The editor reads these two objects each time
  // it scrolls, so it keeps the cursor line above the toolbar (see scrollAvoid.ts).
  const scrollThreshold = useRef(makeThreshold()).current;
  const scrollMargin = useRef(makeMargin()).current;
  const covered = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const openRef = useRef(onOpenNote);
  openRef.current = onOpenNote;
  const keyHandler = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const registerKeys = useCallback((handler: ((e: KeyboardEvent) => boolean) | null) => { keyHandler.current = handler; }, []);
  const [suggest, setSuggest] = useState<NoteLinkSuggestState | null>(null);
  const [suggestDismissed, setSuggestDismissed] = useState(false);
  const [citeSuggest, setCiteSuggest] = useState<CiteSuggestState | null>(null);
  const [citeDismissed, setCiteDismissed] = useState(false);
  const citeKeys = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const registerCiteKeys = useCallback((handler: ((e: KeyboardEvent) => boolean) | null) => { citeKeys.current = handler; }, []);
  const slashKeys = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const registerSlashKeys = useCallback((handler: ((e: KeyboardEvent) => boolean) | null) => { slashKeys.current = handler; }, []);
  const spell = useSpell();
  const spellRef = useRef({ checker: spell.checker, enabled: spell.enabled });
  spellRef.current = { checker: spell.checker, enabled: spell.enabled };
  const [spellErrors, setSpellErrors] = useState<Misspelling[]>([]);
  const [spellClick, setSpellClick] = useState<SpellClick | null>(null);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const symbolKeysOn = useRef(symbolShortcuts);
  symbolKeysOn.current = symbolShortcuts;
  const slashOn = useRef(slashMenu);
  slashOn.current = slashMenu;
  const panel: RailTab | null = railOpen && railView !== "menu" ? railView : null;
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const onRailRef = useRef(onRail);
  onRailRef.current = onRail;
  const setPanel = useCallback((next: RailTab | null | ((p: RailTab | null) => RailTab | null)) => {
    onRailRef.current?.(typeof next === "function" ? next(panelRef.current) : next);
  }, []);

  // Pictures: added from the toolbar, pasted, or dropped. The handlers below are made once, so they go through a ref.
  const addPicturesRef = useRef<(files: File[], at?: number) => void>(() => {});
  const fileInput = useRef<HTMLInputElement>(null);
  const [addingPictures, setAddingPictures] = useState(false);
  const [pictureMessage, setPictureMessage] = useState<string | null>(null);
  const messageTimer = useRef<number | undefined>(undefined);
  const [coveredPx, setCoveredPx] = useState(0);
  const [viewer, setViewer] = useState<{ pictures: ReturnType<typeof collectPictures>; index: number } | null>(null);
  const [activeFootnote, setActiveFootnote] = useState<string | null>(null);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [citationClicks, setCitationClicks] = useState(0);

  const editor = useEditor({
    immediatelyRender: false,
    content: initial.html,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] } }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      }),
      Placeholder.configure({ placeholder: "Start writing…" }),
      CharacterCount,
      ActiveBlock,
      ResizableTable.configure({ resizable: false }), // our own resizing, for mouse and touch
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      NoteLink,
      NoteImage,
      Footnote,
      Citation,
      ReferenceList,
      Comment,
      DashShortcuts,
      Indent,
      Caption,
      SmartTyping,
      SymbolShortcuts.configure({ isEnabled: () => symbolKeysOn.current }),
      Superscript,
      Subscript,
      FindReplace,
      Folds.configure({ initial: () => loadFolds(currentId), onChange: (keys) => saveFolds(currentId, keys) }),
      SpellCheck.configure({
        getChecker: () => spellRef.current.checker,
        isEnabled: () => spellRef.current.enabled,
        onErrors: setSpellErrors,
        onPick: setSpellClick,
      }),
      SlashMenu.configure({
        onChange: (state) => {
          setSlash(state);
          if (!state) setSlashDismissed(false);
        },
        onKey: (event) => slashKeys.current?.(event) ?? false,
        isEnabled: () => slashOn.current,
        onPicture: () => fileInput.current?.click(),
      }),
      NoteLinkSuggestion.configure({
        onChange: (state) => {
          setSuggest(state);
          if (!state) setSuggestDismissed(false);
        },
        onKey: (event) => keyHandler.current?.(event) ?? false,
      }),
      CiteSuggestion.configure({
        onChange: (state) => {
          setCiteSuggest(state);
          if (!state) setCiteDismissed(false);
        },
        onKey: (event) => citeKeys.current?.(event) ?? false,
        // Only opens when there is a source to cite.
        isEnabled: () => Object.values(getLibrary().items).some((x) => !x.gone),
        insert: (id, mode) => {
          const found = getLibrary().items[id];
          const ed = editorRef.current;
          if (ed && found && !found.gone) insertCitation(ed, [found], { mode, locator: "", prefix: "", possessive: false });
        },
      }),
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    editorProps: {
      attributes: { class: "editor-prose", "aria-label": "Document body" },
      scrollThreshold,
      scrollMargin,
      // A screenshot or photo pasted from the clipboard becomes a picture. Pasting text still pastes text.
      handlePaste: (_view, event) => {
        const files = imageFilesFrom(event.clipboardData);
        if (files.length === 0 || (event.clipboardData?.getData("text/plain") ?? "").trim()) return false;
        event.preventDefault();
        addPicturesRef.current(files);
        return true;
      },
      // Picture files dropped from the computer land where they are dropped. Moving things inside the note is untouched.
      handleDrop: (view, event, _slice, moved) => {
        const files = moved ? [] : imageFilesFrom(event.dataTransfer);
        if (files.length === 0) return false;
        event.preventDefault();
        addPicturesRef.current(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
      handleDOMEvents: {
        // Clicking a link to another note opens that note.
        click: (_view, event) => {
          const target = event.target as HTMLElement;
          // Footnote markers and commented words open their panel (and still place the cursor as usual).
          const footnote = target.closest?.("[data-footnote-id]");
          if (footnote) {
            setActiveFootnote(footnote.getAttribute("data-footnote-id"));
            setPanel("footnote");
            return false;
          }
          // A citation opens the Citations panel, where it can be changed.
          if (target.closest?.("[data-citation]")) {
            setCitationClicks((n) => n + 1);
            setPanel("citations");
            return false;
          }
          const comment = target.closest?.("[data-comment-id]:not([data-resolved])");
          if (comment) {
            setActiveComment(comment.getAttribute("data-comment-id"));
            setPanel("comments");
            return false;
          }
          const link = target.closest?.("[data-note-link]");
          if (!link) return false;
          const id = link.getAttribute("data-note-link");
          if (id && !link.hasAttribute("data-missing")) openRef.current?.(id);
          return true;
        },
      },
    },
    onUpdate: ({ editor: e }) => {
      const html = joinSettings(e.getHTML(), settingsRef.current);
      onContentChange(html);
      versions.changed(html);
    },
  });

  const addFootnote = () => {
    if (!editor) return;
    // On an existing marker, edit it. Otherwise add a new one just after the cursor or selection.
    let id: string | null = editor.isActive("footnote") ? (editor.getAttributes("footnote").id as string) : null;
    if (!id) {
      id = uid();
      editor.chain().focus().insertContentAt(editor.state.selection.to, { type: "footnote", attrs: { id, text: "" } }).run();
    }
    setActiveFootnote(id);
    setPanel("footnote");
  };

  const changeSpacing = (next: Spacing) => {
    if (editor) onContentChange(joinSettings(editor.getHTML(), { ...settingsRef.current, spacing: next }));
  };

  editorRef.current = editor;

  // The toolbar reports how tall it is (it grows when a panel opens). If that hides the line you are on, scroll it clear.
  const onCoveredChange = useCallback(
    (px: number) => {
      const grew = px > covered.current + 8;
      covered.current = px;
      setCoveredPx(px);
      applyCovered(scrollThreshold, scrollMargin, px);
      if (grew) requestAnimationFrame(() => editorRef.current?.commands.scrollIntoView());
    },
    [scrollThreshold, scrollMargin],
  );

  useTypewriter(editor, scroller, covered, typewriter);

  const say = useCallback((text: string) => {
    setPictureMessage(text);
    window.clearTimeout(messageTimer.current);
    messageTimer.current = window.setTimeout(() => setPictureMessage(null), 7000);
  }, []);
  useEffect(() => () => window.clearTimeout(messageTimer.current), []);

  // Spelling: rescan when the switch, the dictionary or the personal words change, and hide the browser's own red lines while ours are on.
  useEffect(() => {
    if (!editor) return;
    editor.view.dom.setAttribute("spellcheck", spell.enabled ? "false" : "true");
    (editor.storage as unknown as { spellCheck: { rebuild: () => void } }).spellCheck.rebuild();
  }, [editor, spell.enabled, spell.checker, spell.version]);

  const addPictures = useCallback(
    async (files: File[], at?: number) => {
      const ed = editorRef.current;
      if (!ed || files.length === 0) return;
      setAddingPictures(true);
      try {
        const { images, problems } = await getImageService().addFiles(files);
        if (images.length && !insertImages(ed, images, at)) problems.push("Couldn’t put the picture there. Try another spot in the note.");
        if (problems.length) say(problems.join(" "));
      } finally {
        setAddingPictures(false);
      }
    },
    [say],
  );
  addPicturesRef.current = addPictures;

  const openViewer = useCallback((id: string) => {
    const ed = editorRef.current;
    if (!ed) return;
    const pictures = collectPictures(ed.state.doc);
    if (pictures.length) setViewer({ pictures, index: Math.max(0, pictures.findIndex((p) => p.id === id)) });
  }, []);

  const handledSignal = useRef(focusSignal);
  useEffect(() => {
    if (editor && focusSignal !== handledSignal.current) {
      handledSignal.current = focusSignal;
      editor.commands.focus("start");
    }
  }, [editor, focusSignal]);

  const view = useViewSettings();

  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return { total: 0, selected: 0 };
      const { from, to, empty } = e.state.selection;
      return {
        total: e.storage.characterCount.words() as number,
        selected: empty ? 0 : countWords(e.state.doc.textBetween(from, to, " ", " ")),
      };
    },
  });
  const { total, selected } = counts ?? { total: 0, selected: 0 };

  // Make links show their note's current title (this is what lets them survive renames).
  const noteKey = notes.map((n) => `${n.id}:${n.name}`).join("|");
  useEffect(() => {
    if (editor) syncNoteLinkLabels(editor, notesRef.current);
  }, [editor, noteKey]);

  // Keep in-text citations and the reference list in step with the library and with each other.
  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      timer = undefined;
      if (editor.isDestroyed) return;
      if (syncCitations(editor, getLibrary()).any) startCitationSync();
    };
    const soon = () => { if (timer === undefined) timer = setTimeout(run, 500); };
    run();
    editor.on("update", soon);
    const stop = subscribeLibrary(soon);
    return () => {
      editor.off("update", soon);
      stop();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [editor]);

  // A quiet daily record of words written (kept on this device, not shown yet). The count when the note opens is the starting point.
  const lastWords = useRef<number | null>(null);
  useEffect(() => {
    lastWords.current = editor ? (editor.storage.characterCount.words() as number) : null;
  }, [editor]);
  useEffect(() => {
    if (!editor || lastWords.current === null) return;
    const now = editor.storage.characterCount.words() as number; // read straight from the editor so a stale number can't slip in
    recordWords(wordsWritten(lastWords.current, now));
    lastWords.current = now;
  }, [editor, total]);

  useEffect(() => {
    onWordCount?.(total);
  }, [total, onWordCount]);

  return (
    <main className={cn("flex min-h-0 flex-1 flex-col bg-editor", focusMode && dimOthers && "focus-dim")}>
      {findOpen && editor && !focusMode && <FindBar editor={editor} focusSignal={findSignal} onClose={() => onFindClose?.()} />}
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} className="h-full overflow-y-auto" style={{
            "--zoom": view.zoom / 100,
            "--lh": spacing.lineHeight,
            "--ps": `${spacing.paragraph}em`,
            "--ws": `${spacing.word}em`,
          } as CSSProperties}>
          <div className={cn("mx-auto w-full px-5 pt-10 sm:px-8 sm:pt-14", typewriter ? "pb-[55vh]" : "pb-32", WIDTH_CLASS[view.width])}>
            <input
              data-note-title
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); editor?.commands.focus("start"); }
              }}
              placeholder="Untitled"
              aria-label="Document title"
              className="note-title mb-6 w-full bg-transparent font-serif font-semibold tracking-tight outline-none placeholder:text-muted"
            />
            {!focusMode && <TagChips tags={tags} onTagClick={onTagClick} />}
            <ImageViewerContext.Provider value={openViewer}>
              <EditorContent editor={editor} />
            </ImageViewerContext.Provider>
            {editor && (
              <FootnoteList
                editor={editor}
                onOpen={(id) => { setActiveFootnote(id); setPanel("footnote"); }}
              />
            )}
          </div>
        </div>
        {editor && !focusMode && (
          <Toolbar
            editor={editor}
            onCoveredChange={onCoveredChange}
            spacing={spacing}
            onSpacingChange={changeSpacing}
            onMore={() => onToggleRail?.()}
            extra={{
              buttons: [
                {
                  id: "comments",
                  icon: MessageSquarePlus,
                  label: "Comments",
                  active: panel === "comments",
                  onClick: () => setPanel((p) => (p === "comments" ? null : "comments")),
                },
              ],
              panel: null,
              onClose: () => undefined,
            }}
          />
        )}
      </div>
      {editor && !focusMode && railHost && panel &&
        createPortal(
          <>
            {panel === "format" && <FormatPanel editor={editor} spacing={spacing} onSpacingChange={changeSpacing} />}
            {panel === "outline" && (
              <OutlineTab editor={editor} onJumped={() => { if (window.matchMedia("(max-width: 767px)").matches) setPanel(null); }} />
            )}
            {panel === "insert" && (
              <InsertPanel
                editor={editor}
                notes={notes}
                currentId={currentId ?? null}
                onPicture={() => fileInput.current?.click()}
                onFootnote={() => { addFootnote(); }}
                onTable={() => setPanel("table")}
              />
            )}
            {panel === "table" && <TablePanel editor={editor} />}
            {panel === "comments" && <CommentsPanel editor={editor} activeId={activeComment} onActive={setActiveComment} onJumped={() => { if (window.matchMedia("(max-width: 767px)").matches) setPanel(null); }} />}
            {panel === "footnote" && (
              <FootnoteTab editor={editor} activeId={activeFootnote} onActive={setActiveFootnote} onAdd={addFootnote} onDone={() => undefined} />
            )}
            {panel === "spellcheck" && (
              <SpellTab
                enabled={spell.enabled}
                ready={!!spell.checker}
                errors={spellErrors}
                personal={spell.personal}
                onEnabled={spell.setEnabled}
                onPersonal={spell.setPersonal}
                onJump={(e) => {
                  editor.chain().focus().setTextSelection({ from: e.from, to: e.to }).scrollIntoView().run();
                  const a = editor.view.coordsAtPos(e.from);
                  const b = editor.view.coordsAtPos(e.to, -1);
                  setSpellClick({ word: e.word, from: e.from, to: e.to, rect: { left: a.left, top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) } });
                }}
              />
            )}
            {panel === "citations" && <CitationsTab editor={editor} focusToken={citationClicks} onJumped={() => { if (window.matchMedia("(max-width: 767px)").matches) setPanel(null); }} />}
            {panel === "statistics" && <StatsTab editor={editor} />}
            {panel === "templates" && (
              <TemplatesTab defaultName={title || "Untitled"} onSave={(n) => onSaveTemplate?.(n) ?? ""} onNew={() => onNewFromTemplate?.()} />
            )}
            {panel === "history" && currentId && (
              <HistoryTab
                noteId={currentId}
                currentLines={() => noteLines(editor.getHTML())}
                onSaveNow={(name) => getHistory().capture(currentId, joinSettings(editor.getHTML(), settingsRef.current), "manual", { name, force: true })}
                onRestore={(snap: Snapshot) => {
                  // Keep what is there now as a version first, so a restore can always be taken back.
                  void getHistory().capture(currentId, joinSettings(editor.getHTML(), settingsRef.current), "restore").then(() => {
                    editor.commands.setContent(bodyOf(snap.html), true);
                  });
                }}
              />
            )}
            {panel === "capsule" && currentId && (
              <CapsuleTab noteKey={currentId} noteName={title} getContent={() => joinSettings(editor.getHTML(), settingsRef.current)} />
            )}
            {panel === "export" && <ExportPanel onExport={(f) => onExport?.(f)} />}
          </>,
          railHost,
        )}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Add pictures"
        onChange={(e) => {
          // Every chosen file goes to the checker, which explains anything it can't use.
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          void addPictures(picked);
        }}
      />
      {(addingPictures || pictureMessage) && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 z-30 flex max-w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-2 rounded-xl border border-line bg-paper px-3.5 py-2 text-sm shadow-lg"
          style={{ bottom: coveredPx + 44 }}
        >
          {addingPictures && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted" />}
          <span>{addingPictures ? "Adding picture…" : pictureMessage}</span>
        </div>
      )}
      {viewer && (
        <ImageLightbox
          images={viewer.pictures}
          index={viewer.index}
          onIndex={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
        />
      )}
      {editor && spellClick && spell.checker && spell.enabled && (
        <SpellPopup
          click={spellClick}
          suggestions={spell.checker.suggest(spellClick.word)}
          onReplace={(text) => { replaceWord(editor, spellClick.from, spellClick.to, text); setSpellClick(null); }}
          onAdd={() => { spell.addWord(spellClick.word); setSpellClick(null); }}
          onIgnore={() => { spell.ignoreWord(spellClick.word); setSpellClick(null); }}
          onClose={() => setSpellClick(null)}
        />
      )}
      {slash && !slashDismissed && slashMenu && (
        <SlashMenuView state={slash} registerKeys={registerSlashKeys} onDismiss={() => setSlashDismissed(true)} />
      )}
      {suggest && !suggestDismissed && (
        <NoteLinkMenu
          state={suggest}
          notes={notes}
          currentId={currentId ?? null}
          registerKeys={registerKeys}
          onDismiss={() => setSuggestDismissed(true)}
        />
      )}
      {citeSuggest && !citeDismissed && (
        <CiteMenu state={citeSuggest} registerKeys={registerCiteKeys} onDismiss={() => setCiteDismissed(true)} />
      )}
      {!focusMode && (
      <footer className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-line px-4 text-xs text-muted">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5">
            Zoom
            <select
              className={selectClass}
              value={view.zoom}
              onChange={(e) => view.update({ zoom: Number(e.target.value) as Zoom })}
            >
              {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
            </select>
          </label>
          <label className="hidden items-center gap-1.5 sm:flex">
            Width
            <select
              className={selectClass}
              value={view.width}
              onChange={(e) => view.update({ width: e.target.value as PageWidth })}
            >
              {WIDTHS.map((w) => <option key={w} value={w}>{WIDTH_LABEL[w]}</option>)}
            </select>
          </label>
        </div>
        <div className="flex items-center gap-3">
          {goal !== null && <GoalMeter words={total} goal={goal} />}
          <span>
            {selected > 0 ? `${selected} of ${total}` : total} {total === 1 ? "word" : "words"}
            <span className="hidden sm:inline"> · {Math.max(1, Math.round(total / 230))} min read</span>
          </span>
        </div>
      </footer>
      )}
    </main>
  );
}
