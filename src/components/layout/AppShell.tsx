"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { UserInfo } from "@/lib/types";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspace } from "@/hooks/useWorkspace";
import { useTimer } from "@/hooks/useTimer";
import { useTagIndex } from "@/hooks/useTagIndex";
import { useImageUploads } from "@/hooks/useImageUploads";
import { splitSettings, updateSettings } from "@/lib/editor/noteSettings";
import { canonicalId, findNoteById, noteAliases } from "@/lib/noteIds";
import { FocusBar } from "@/components/tools/FocusBar";
import { TimerDoneDialog } from "@/components/tools/TimerDoneDialog";
import { Editor } from "@/components/editor/Editor";
import { NoticeBar } from "./NoticeBar";
import { Sidebar } from "./Sidebar";
import { useQuietTyping } from "@/hooks/useQuietTyping";
import { exportNote } from "@/lib/export/browser";
import type { ExportFormat } from "@/lib/export/exportNote";
import { RightSidebar } from "./RightSidebar";
import { TopBar } from "./TopBar";
import type { RailTab, RailView } from "@/components/editor/railTabs";
import { TopTools } from "./TopTools";
import { StartScreen } from "./StartScreen";
import { SearchPalette } from "./SearchPalette";
import { TemplatePicker } from "./TemplatePicker";
import { WritingProgress } from "./WritingProgress";
import { MilestoneWatcher } from "./MilestoneWatcher";
import { cleanForTemplate, fromBuiltin, fromUserTemplate, templatesFolder, TEMPLATE_FOLDER_NAME } from "@/lib/templates/templates";
import { uid } from "@/lib/utils";
import { useCapsules } from "@/hooks/useCapsules";
import { activeFor, hideSealed, readyCapsules, type Capsule } from "@/lib/capsule/capsule";
import { openSealed, todayKey } from "@/lib/capsule/capsuleStore";
import { onThisDay } from "@/lib/onThisDay";
import { useOnThisDaySwitch } from "@/hooks/useOnThisDay";
import { CapsuleLock } from "./CapsuleLock";
import { CapsuleView } from "./CapsuleView";
import type { WorkspaceNode } from "@/lib/types";

const DIM_KEY = "noenotes-focus-dim";
const TYPEWRITER_KEY = "noenotes-typewriter";
const QUIET_KEY = "noenotes-quiet";
const SLASH_KEY = "noenotes-slash";
const SYMBOL_KEYS_KEY = "noenotes-symbol-keys";

export function AppShell({ user }: { user: UserInfo }) {
  const realWs = useWorkspace();
  const { capsules } = useCapsules();
  // Today's day, kept current so a capsule's countdown and "ready" state change at midnight.
  const [today, setToday] = useState(() => todayKey());
  useEffect(() => {
    const t = window.setInterval(() => setToday(todayKey()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  // The rest of the app sees sealed notes with the capsule's title and no text (so they can't turn up in search, counts or links).
  // Backups use the real notes.
  const shownNodes = useMemo(() => hideSealed(realWs.nodes, capsules), [realWs.nodes, capsules]);
  const ws = useMemo(() => ({ ...realWs, nodes: shownNodes }), [realWs, shownNodes]);
  const [capsuleView, setCapsuleView] = useState<{ id: string; justOpened: boolean } | null>(null);
  const [orphan, setOrphan] = useState<Capsule | null>(null);
  const { theme, toggle } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focusSignal, setFocusSignal] = useState(0);
  const [focus, setFocus] = useState(false);
  const [dimOthers, setDimOthers] = useState(false);
  const [words, setWords] = useState(0);
  const [typewriter, setTypewriter] = useState(false);
  const [quiet, setQuiet] = useState(false); // off unless switched on
  const [slash, setSlash] = useState(true); // on unless switched off
  const [symbolKeys, setSymbolKeys] = useState(false); // off unless switched on
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  // The template list; the new note goes in this folder (null: top level).
  const [templates, setTemplates] = useState<{ parentId: string | null } | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findSignal, setFindSignal] = useState(0);
  // The right-hand side panel: open or closed, and which tool it is on (kept while it is closed).
  const [right, setRight] = useState<{ open: boolean; view: RailView }>({ open: false, view: "menu" });
  const [railHost, setRailHost] = useState<HTMLDivElement | null>(null);
  const openRight = useCallback((tab: RailTab | null) => setRight((r) => (tab ? { open: true, view: tab } : { ...r, open: false })), []);
  const toggleRight = useCallback(() => setRight((r) => ({ ...r, open: !r.open })), []);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const timer = useTimer();
  const picturesWaiting = useImageUploads();

  useEffect(() => {
    try {
      setDimOthers(localStorage.getItem(DIM_KEY) === "1");
      setTypewriter(localStorage.getItem(TYPEWRITER_KEY) === "1");
      setQuiet(localStorage.getItem(QUIET_KEY) === "1");
      setSlash(localStorage.getItem(SLASH_KEY) !== "0");
      setSymbolKeys(localStorage.getItem(SYMBOL_KEYS_KEY) === "1");
    } catch { /* storage unavailable */ }
  }, []);
  const changeTypewriter = useCallback((on: boolean) => {
    setTypewriter(on);
    try { localStorage.setItem(TYPEWRITER_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
  }, []);
  const changeSymbolKeys = useCallback((on: boolean) => {
    setSymbolKeys(on);
    try { localStorage.setItem(SYMBOL_KEYS_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
  }, []);
  const changeSlash = useCallback((on: boolean) => {
    setSlash(on);
    try { localStorage.setItem(SLASH_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
  }, []);
  const changeQuiet = useCallback((on: boolean) => {
    setQuiet(on);
    try { localStorage.setItem(QUIET_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
  }, []);
  useQuietTyping(quiet && !focus);
  const changeDim = useCallback((dim: boolean) => {
    setDimOthers(dim);
    try { localStorage.setItem(DIM_KEY, dim ? "1" : "0"); } catch { /* storage unavailable */ }
  }, []);

  // Esc leaves focus mode.
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFocus(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setSidebarOpen(false);
  }, []);

  // Ctrl/⌘ + \ toggles the sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Search across all notes: Ctrl/⌘ + Shift + F anywhere, or Ctrl/⌘ + K when the cursor is not in a note (there it makes a link).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const inNote = !!(document.activeElement as HTMLElement | null)?.closest?.(".ProseMirror");
      if ((key === "f" && e.shiftKey) || (key === "k" && !e.shiftKey && !inNote)) {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const current = ws.nodes.find((n) => n.id === ws.activeId && n.kind === "doc") ?? null;
  // A sealed note shows a lock screen instead of the editor.
  const lockedCapsule = current?.sealedUntil ? activeFor(capsules, canonicalId(current)) : null;
  const active = current && !lockedCapsule && !orphan ? current : null;
  useEffect(() => { setOrphan(null); }, [ws.activeId]);
  const openCapsuleNow = (c: Capsule) => {
    if (openSealed(c.id)) setCapsuleView({ id: c.id, justOpened: true });
  };
  const [memoriesOn] = useOnThisDaySwitch();
  const memories = useMemo(() => (memoriesOn ? onThisDay(ws.nodes, new Date()) : []), [memoriesOn, ws.nodes, today]);
  const readyList = readyCapsules(capsules, today).map((c) => ({ id: c.id, title: c.title }));
  const showCapsuleNote = (id: string) => {
    const c = capsules.items[id];
    const note = c ? ws.nodes.find((n) => n.kind === "doc" && canonicalId(n) === c.noteKey) : undefined;
    if (note) ws.select(note.id); else if (c) setOrphan(c);
  };
  const runExport = (format: ExportFormat) => {
    if (!active) return;
    setExportMsg(format === "pdf" ? "Getting the note ready to print…" : null);
    exportNote(format, { name: active.name, content: active.content })
      .then((message) => setExportMsg(message))
      .catch(() => setExportMsg("Couldn’t export this note. Try again, or try another format."));
  };
  const saveTemplate = (name: string): string => {
    if (!active) return "";
    const now = Date.now();
    const added: WorkspaceNode[] = [];
    let folder = templatesFolder(ws.nodes);
    if (!folder) {
      folder = { id: uid(), kind: "folder", name: TEMPLATE_FOLDER_NAME, parentId: null, favorite: false, content: "", createdAt: now, updatedAt: now };
      added.push(folder);
    }
    added.push({
      id: uid(), kind: "doc", name: name.trim() || "Untitled template", parentId: folder.id, favorite: false,
      content: cleanForTemplate(active.content), createdAt: now, updatedAt: now,
    });
    ws.importNodes(added);
    return `Saved in your “${TEMPLATE_FOLDER_NAME}” folder.`;
  };
  const parent = current ? ws.nodes.find((n) => n.id === current.parentId) : null;
  const crumbs = current && !orphan ? [...(parent ? [parent.name] : []), current.name || "Untitled"] : [];
  // Every note, for linking between notes. Each shows the folders it sits in.
  const noteRefs = useMemo(() => {
    const byId = new Map(ws.nodes.map((n) => [n.id, n]));
    return ws.nodes
      .filter((n) => n.kind === "doc")
      .map((n) => {
        const folders: string[] = [];
        for (let p = n.parentId ? byId.get(n.parentId) : undefined; p && folders.length < 5; p = p.parentId ? byId.get(p.parentId) : undefined) {
          folders.unshift(p.name || "Untitled");
        }
        return { id: canonicalId(n), aliases: noteAliases(n), name: n.name || "Untitled", path: folders.join(" / ") };
      });
  }, [ws.nodes]);

  const tagIndex = useTagIndex(ws.nodes);
  const activeTags = active ? (tagIndex.byNote.get(active.id) ?? []) : [];
  const changeTags = (next: string[]) => {
    if (active) ws.setContent(active.id, updateSettings(active.content, { tags: next }));
  };
  const showTag = (tag: string) => {
    setTagFilter(tag);
    setSidebarOpen(true);
  };

  const goal = active ? splitSettings(active.content).settings.goal : null;
  const changeGoal = (next: number | null) => {
    if (active) ws.setContent(active.id, updateSettings(active.content, { goal: next }));
  };

  // Find and replace belongs to the note that is open: it closes when another note is opened, and in focus mode.
  const activeId = active?.id ?? null;
  useEffect(() => { setFindOpen(false); }, [activeId, focus]);
  const openFind = useCallback(() => {
    setFindOpen(true);
    setFindSignal((n) => n + 1);
  }, []);

  // Ctrl/⌘ + F opens Find in the note (instead of the browser's own find) while a note is open.
  useEffect(() => {
    if (!activeId || focus) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        openFind();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, focus, openFind]);

  // Focus mode only makes sense with a note open.
  useEffect(() => {
    if (!active) setFocus(false);
  }, [active]);

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar
        open={sidebarOpen && !focus}
        onClose={() => setSidebarOpen(false)}
        ws={ws}
        allNodes={realWs.nodes}
        capsules={capsules}
        today={today}
        onShowCapsule={setOrphan}
        onViewArchived={(c) => setCapsuleView({ id: c.id, justOpened: false })}
        user={user}
        onFocusEditor={() => setFocusSignal((n) => n + 1)}
        tagIndex={tagIndex}
        tagFilter={tagFilter}
        onTagFilter={setTagFilter}
        onTemplates={(parentId) => setTemplates({ parentId })}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {!focus && (
          <TopBar
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            crumbs={crumbs}
            status={ws.status}
            onRetry={ws.syncNow}
            theme={theme}
            onToggleTheme={toggle}
            picturesWaiting={picturesWaiting}
            onSearch={() => setSearchOpen(true)}
            onProgress={() => setProgressOpen(true)}
            onOpenRight={active && !right.open ? toggleRight : null}
            tools={
              <TopTools
                hasNote={active !== null}
                goal={goal}
                words={words}
                onGoalChange={changeGoal}
                dim={dimOthers}
                onDimChange={changeDim}
                onStartFocus={() => setFocus(true)}
                typewriter={typewriter}
                onTypewriterChange={changeTypewriter}
                slash={slash}
                onSlashChange={changeSlash}
                symbolKeys={symbolKeys}
                onSymbolKeysChange={changeSymbolKeys}
                quiet={quiet}
                onQuietChange={changeQuiet}
                timer={timer}
                tags={activeTags}
                allTags={tagIndex.all}
                onTagsChange={changeTags}
                findOpen={findOpen}
                onExport={runExport}
                onFind={() => (findOpen ? setFindOpen(false) : openFind())}
              />
            }
          />
        )}
        {exportMsg && <NoticeBar message={exportMsg} onDismiss={() => setExportMsg(null)} />}
        {ws.notice && <NoticeBar message={ws.notice} onDismiss={ws.dismissNotice} />}
        {!ws.ready ? (
          <main className="flex-1" aria-busy="true" />
        ) : orphan ? (
          <CapsuleLock capsule={orphan} todayKey={today} onOpen={() => { openCapsuleNow(orphan); setOrphan(null); }} />
        ) : lockedCapsule ? (
          <CapsuleLock capsule={lockedCapsule} todayKey={today} onOpen={() => openCapsuleNow(lockedCapsule)} />
        ) : active ? (
          <Editor
            key={`${active.id}:${ws.revision}`}
            focusSignal={focusSignal}
            title={active.name}
            content={active.content}
            onTitleChange={(name) => ws.rename(active.id, name)}
            onContentChange={(html) => ws.setContent(active.id, html)}
            focusMode={focus}
            dimOthers={dimOthers}
            typewriter={typewriter}
            slashMenu={slash}
            symbolShortcuts={symbolKeys}
            onExport={runExport}
            onSaveTemplate={saveTemplate}
            onNewFromTemplate={() => setTemplates({ parentId: null })}
            onWordCount={setWords}
            onTagClick={showTag}
            railOpen={right.open}
            railView={right.view}
            onRail={openRight}
            onToggleRail={toggleRight}
            railHost={railHost}
            findOpen={findOpen}
            findSignal={findSignal}
            onFindClose={() => setFindOpen(false)}
            notes={noteRefs}
            currentId={canonicalId(active)}
            onOpenNote={(linkId) => {
              const target = findNoteById(ws.nodes, linkId);
              if (target) ws.select(target.id);
            }}
          />
        ) : (
          <StartScreen nodes={ws.nodes} onOpen={(n) => ws.select(n.id)} onNew={() => ws.create("doc", null)} onTemplates={() => setTemplates({ parentId: null })} onProgress={() => setProgressOpen(true)} ready={readyList} onReady={showCapsuleNote} memories={memories} />
        )}
      </div>
      {active && !focus && (
        <RightSidebar
          open={right.open}
          view={right.view}
          onView={(view) => setRight({ open: true, view })}
          onClose={() => setRight((r) => ({ ...r, open: false }))}
          host={setRailHost}
        />
      )}
      {capsuleView && (
        <CapsuleView
          capsuleId={capsuleView.id}
          justOpened={capsuleView.justOpened}
          hasNote={(() => { const c = capsules.items[capsuleView.id]; return Boolean(c && ws.nodes.some((n) => n.kind === "doc" && canonicalId(n) === c.noteKey)); })()}
          onGoToNote={() => {
            const c = capsules.items[capsuleView.id];
            const note = c ? ws.nodes.find((n) => n.kind === "doc" && canonicalId(n) === c.noteKey) : undefined;
            if (note) ws.select(note.id);
            setCapsuleView(null);
          }}
          onCopyAsNote={(name, html) => { ws.createWith(null, name, html); setCapsuleView(null); }}
          onClose={() => setCapsuleView(null)}
        />
      )}
      {focus && <FocusBar onExit={() => setFocus(false)} timer={timer} goal={goal} words={words} />}
      <TimerDoneDialog timer={timer} />
      <WritingProgress open={progressOpen} nodes={ws.nodes} onClose={() => setProgressOpen(false)} />
      <MilestoneWatcher nodes={ws.nodes} disabled={focus} />
      <TemplatePicker
        open={templates !== null}
        nodes={ws.nodes}
        folderName={ws.nodes.find((n) => n.id === templates?.parentId)?.name ?? null}
        onClose={() => setTemplates(null)}
        onBuiltin={(t) => { const made = fromBuiltin(t); ws.createWith(templates?.parentId ?? null, made.name, made.content); setTemplates(null); }}
        onMine={(n) => { const made = fromUserTemplate(n); ws.createWith(templates?.parentId ?? null, made.name, made.content); setTemplates(null); }}
      />
      <SearchPalette open={searchOpen} nodes={ws.nodes} onClose={() => setSearchOpen(false)} onOpenNote={(id) => ws.select(id)} />
    </div>
  );
}
