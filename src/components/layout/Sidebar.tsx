"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowDownUp, ChevronRight, FilePlus, FolderPlus, Hourglass, LayoutTemplate, Lock, Search, Star, Trash2 } from "lucide-react";
import type { Workspace } from "@/hooks/useWorkspace";
import type { UserInfo, WorkspaceNode } from "@/lib/types";
import { cn, stripHtml } from "@/lib/utils";
import type { TagIndex } from "@/hooks/useTagIndex";
import { tagKey } from "@/lib/editor/noteSettings";
import { byDisplayOrder } from "@/lib/tree";
import { TagList } from "./TagList";
import { FileTree } from "@/components/navigation/FileTree";
import { TreeRow, sortMenuItems, type TreeActions } from "@/components/navigation/TreeRow";
import { DragGhost, TreeDragProvider, useTreeDrag } from "@/components/navigation/treeDrag";
import { Menu } from "@/components/ui/Menu";
import { planStep } from "@/lib/order";
import { useSidebarWidth } from "@/hooks/useSidebarWidth";
import { SIDEBAR_MAX, SIDEBAR_MIN } from "@/lib/sidebarWidth";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { Logo } from "@/components/ui/Logo";
import { MoveDialog } from "@/components/ui/MoveDialog";
import { TrashDialog } from "@/components/ui/TrashDialog";
import { ProfileMenu } from "./ProfileMenu";
import { archivedCapsules, canOpen, formatDay, dayKeyOf, sealedCapsules, type Capsule, type Capsules } from "@/lib/capsule/capsule";
import { canonicalId } from "@/lib/noteIds";

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  /** Moves the cursor into the open note's text. */
  onFocusEditor: () => void;
  ws: Workspace;
  user: UserInfo;
  /** The tags of every note. */
  tagIndex: TagIndex;
  /** Show only notes with this tag, or null for everything. */
  tagFilter: string | null;
  onTagFilter: (tag: string | null) => void;
  /** Opens the template list; the new note goes in this folder (null: top level). */
  onTemplates?: (parentId: string | null) => void;
  /** Time capsules, and today's day (YYYY-MM-DD). */
  capsules: Capsules;
  today: string;
  /** Every note as it really is (for backups). `ws.nodes` has sealed notes hidden. */
  allNodes: WorkspaceNode[];
  /** A sealed capsule whose note can't be found in the list. */
  onShowCapsule: (capsule: Capsule) => void;
  /** An opened capsule from the archive. */
  onViewArchived: (capsule: Capsule) => void;
}

export function Sidebar({ open, onClose, onFocusEditor, ws, user, tagIndex, tagFilter, onTagFilter, onTemplates, capsules, today, allNodes, onShowCapsule, onViewArchived }: SidebarProps) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WorkspaceNode | null>(null);
  const [moving, setMoving] = useState<WorkspaceNode | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null); // folder that new items are created in
  const [rootMenu, setRootMenu] = useState<DOMRect | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [sealedOpen, setSealedOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  // The width can be changed on a computer by dragging the sidebar's right edge. It is remembered on this device.
  const sidebarWidth = useSidebarWidth();
  const [resizing, setResizing] = useState(false);
  const resizeStart = useRef<{ x: number; width: number } | null>(null);
  const endResize = (clientX: number | null) => {
    const start = resizeStart.current;
    if (!start) return;
    resizeStart.current = null;
    setResizing(false);
    sidebarWidth.commit(clientX === null ? sidebarWidth.width : start.width + clientX - start.x);
  };

  // After loading, open the folders that contain the current document.
  useEffect(() => {
    if (!ws.ready) return;
    const ids: string[] = [];
    let cur = ws.nodes.find((n) => n.id === ws.activeId);
    setTargetId(cur?.parentId ?? null);
    while (cur?.parentId) {
      const parentId: string = cur.parentId;
      ids.push(parentId);
      cur = ws.nodes.find((n) => n.id === parentId);
    }
    if (ids.length) setExpanded((s) => new Set([...s, ...ids]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.ready]);

  const target = ws.nodes.find((n) => n.id === targetId && n.kind === "folder") ?? null;
  const expand = (id: string) => setExpanded((s) => new Set(s).add(id));
  const closeOnMobile = () => {
    if (window.matchMedia("(max-width: 767px)").matches) onClose();
  };

  const createHere = (kind: "doc" | "folder") => {
    if (target) expand(target.id);
    setEditingId(ws.create(kind, target?.id ?? null));
  };

  // "Move to folder…": the item goes to the end of that folder, which then opens.
  const moveTo = (id: string, parentId: string | null) => {
    if (ws.move(id, parentId) && parentId) expand(parentId);
  };

  // Dragging to reorder or to move into a folder. A folder you drop into opens so you can see where it went.
  const drag = useTreeDrag({
    nodes: ws.nodes,
    expanded,
    place: (id, to) => {
      const ok = ws.place(id, to);
      if (ok && to.parentId) expand(to.parentId);
      return ok;
    },
  });

  const actions: TreeActions = {
    onSelect: (n) => {
      ws.select(n.id);
      setTargetId(n.parentId);
      closeOnMobile();
    },
    onToggle: (id) => {
      setTargetId(id);
      setExpanded((s) => {
        const next = new Set(s);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    },
    onStartRename: setEditingId,
    onCommitRename: (id, name, viaEnter) => {
      if (name.trim()) ws.rename(id, name.trim());
      setEditingId(null);
      // Pressing Enter on the open note's name (e.g. a brand-new note) goes straight to writing.
      if (viaEnter && id === ws.activeId) {
        closeOnMobile();
        onFocusEditor();
      }
    },
    onCancelRename: () => setEditingId(null),
    onDelete: setPendingDelete,
    onFavorite: ws.toggleFavorite,
    onPin: ws.togglePin,
    onAddDoc: (parentId) => {
      expand(parentId);
      setTargetId(parentId);
      setEditingId(ws.create("doc", parentId));
    },
    onMove: setMoving,
    onStep: ws.step,
    canStep: (id, direction) => planStep(ws.nodes, id, direction) !== null,
    onSort: ws.sortFolder,
  };

  const q = query.trim().toLowerCase();
  const wantedTag = tagFilter ? tagKey(tagFilter) : null;
  const filtering = Boolean(q || wantedTag);
  const results = useMemo(() => {
    if (!filtering) return [];
    return ws.nodes
      .filter((n) => {
        if (n.kind !== "doc") return false;
        const tags = tagIndex.byNote.get(n.id) ?? [];
        if (wantedTag && !tags.some((t) => tagKey(t) === wantedTag)) return false;
        if (!q) return true;
        return (
          n.name.toLowerCase().includes(q) ||
          tags.some((t) => t.toLowerCase().includes(q)) ||
          stripHtml(n.content).toLowerCase().includes(q)
        );
      })
      .sort(byDisplayOrder);
  }, [filtering, q, wantedTag, ws.nodes, tagIndex]);
  const sealed = sealedCapsules(capsules);
  const archived = archivedCapsules(capsules);
  const readyCount = sealed.filter((c) => canOpen(c, today)).length;
  const openSealedRow = (c: Capsule) => {
    const note = ws.nodes.find((n) => n.kind === "doc" && canonicalId(n) === c.noteKey);
    if (note) { ws.select(note.id); setTargetId(note.parentId); closeOnMobile(); } else onShowCapsule(c);
  };
  const favorites = ws.nodes.filter((n) => n.kind === "doc" && n.favorite);
  const folderName = (n: WorkspaceNode) => ws.nodes.find((p) => p.id === n.parentId)?.name;

  const flatRow = (n: WorkspaceNode, hint?: string) => (
    <TreeRow
      key={n.id}
      {...actions}
      node={n}
      depth={0}
      active={n.id === ws.activeId}
      expanded={false}
      editing={n.id === editingId}
      hint={hint}
      flat
    />
  );

  return (
    <TreeDragProvider value={drag}>
      <DragGhost ghost={drag.ghost} />
      {/* Mobile backdrop */}
      <div
        onClick={onClose}
        aria-hidden
        className={cn(
          "fixed inset-0 z-30 bg-black/40 transition-opacity md:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        aria-label="Documents"
        className={cn(
          "quiet-bar fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-line bg-sidebar",
          resizing ? "transition-none" : "transition-all duration-200",
          "md:relative md:z-auto md:w-[var(--sb-w)]",
          open ? "translate-x-0" : "-translate-x-full md:translate-x-0 md:-ml-[var(--sb-w)]",
        )}
        style={{ "--sb-w": `${sidebarWidth.width}px` } as CSSProperties}
      >
        <div className="flex h-12 items-center justify-between px-3">
          <div className="flex min-w-0 items-center gap-2">
            <Logo size={24} decorative className="shrink-0 ring-1 ring-line" />
            <span className="truncate font-serif text-lg font-semibold tracking-tight">NeoNotes</span>
          </div>
          <div className="flex items-center">
            {onTemplates && (
              <IconButton icon={LayoutTemplate} label="New note from a template" onClick={() => onTemplates(target?.id ?? null)} />
            )}
            <IconButton
              icon={FolderPlus}
              label={target ? `New folder in ${target.name}` : "New folder"}
              onClick={() => createHere("folder")}
            />
          </div>
        </div>

        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => createHere("doc")}
            title={target ? `New note in ${target.name}` : "New note"}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-raised px-3 text-sm font-medium text-ink transition-colors hover:bg-hover"
          >
            <FilePlus className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
            <span className="shrink-0">New note</span>
            {target && <span className="min-w-0 truncate text-xs font-normal text-muted">in {target.name}</span>}
          </button>
        </div>

        <div className="px-3 pb-3">
          <label className="flex h-8 items-center gap-2 rounded-md border border-line-strong bg-paper px-2 text-muted focus-within:border-accent">
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documents"
              aria-label="Search documents"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
            />
          </label>
        </div>

        <nav data-tree-scroll className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {filtering ? (
            <>
              {!q && <TagList tags={tagIndex.all} active={tagFilter} onPick={onTagFilter} />}
              {tagFilter && (
                <div className="mb-1 flex items-center justify-between gap-2 px-2 py-1 text-xs">
                  <span className="truncate text-muted">
                    Notes tagged <span className="text-accent">#{tagFilter}</span>
                  </span>
                  <button type="button" onClick={() => onTagFilter(null)} className="shrink-0 text-muted underline-offset-2 hover:text-ink hover:underline">
                    Clear
                  </button>
                </div>
              )}
              {results.length ? (
                <div className="flex flex-col gap-0.5">{results.map((n) => flatRow(n, folderName(n)))}</div>
              ) : (
                <p className="px-2 py-3 text-sm text-muted">
                  {q ? `No documents match “${query}”.` : "No notes have this tag."}
                </p>
              )}
            </>
          ) : (
            <>
              <TagList tags={tagIndex.all} active={tagFilter} onPick={onTagFilter} />
              {favorites.length > 0 && (
                <section className="mb-4">
                  <h2 className="flex items-center gap-1.5 px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <Star className="h-3 w-3" strokeWidth={2} /> Favorites
                  </h2>
                  <div className="flex flex-col gap-0.5">{favorites.map((n) => flatRow(n))}</div>
                </section>
              )}
              {(sealed.length > 0 || archived.length > 0) && (
                <section className="mb-4" aria-label="Sealed notes">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <button type="button" aria-expanded={sealedOpen} onClick={() => setSealedOpen((o) => !o)} className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left transition-colors hover:text-ink">
                      <ChevronRight className={cn("h-3 w-3 transition-transform", sealedOpen && "rotate-90")} strokeWidth={2} />
                      <Hourglass className="h-3 w-3" strokeWidth={2} /> Sealed
                      {sealed.length > 0 && (
                        <span aria-label={`${sealed.length} sealed`} className={cn("ml-auto rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums", readyCount > 0 ? "bg-accent text-paper" : "bg-raised text-muted")}>{sealed.length}</span>
                      )}
                    </button>
                  </h2>
                  {sealedOpen && (
                    <div className="flex flex-col gap-0.5">
                      {sealed.map((c) => (
                        <button key={c.id} type="button" onClick={() => openSealedRow(c)} className="flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-ink transition-colors hover:bg-hover [@media(hover:none)]:min-h-10">
                          <Lock className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{c.title}</span>
                            <span className={cn("block truncate text-xs", canOpen(c, today) ? "font-medium text-accent" : "text-muted")}>{canOpen(c, today) ? "Ready to open" : `Opens ${formatDay(c.openOn)}`}</span>
                          </span>
                        </button>
                      ))}
                      {archived.length > 0 && (
                        <div className="mt-1 pl-3">
                          <button type="button" aria-expanded={archiveOpen} onClick={() => setArchiveOpen((o) => !o)} className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors hover:text-ink">
                            <ChevronRight className={cn("h-3 w-3 transition-transform", archiveOpen && "rotate-90")} strokeWidth={2} />
                            Archive
                            <span className="ml-auto rounded-full bg-raised px-1.5 py-px text-[10px] tabular-nums">{archived.length}</span>
                          </button>
                          {archiveOpen && archived.map((c) => (
                            <button key={c.id} type="button" onClick={() => onViewArchived(c)} className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-ink transition-colors hover:bg-hover [@media(hover:none)]:min-h-10">
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">{c.title}</span>
                                <span className="block truncate text-xs text-muted">Opened {formatDay(dayKeyOf(new Date(c.openedAt ?? 0)))}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
              <section>
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                  <h2 className="min-w-0 flex-1">
                    <button
                      type="button"
                      title="Create new items at the top level, or drop a note here to move it out of its folder"
                      onClick={() => setTargetId(null)}
                      {...drag.rootProps}
                      className={cn(
                        "flex w-full items-center gap-1.5 rounded px-2 py-1 text-left transition-colors hover:text-ink",
                        drag.indicator?.kind === "root" && "bg-accent-soft ring-1 ring-accent",
                      )}
                    >
                      Documents
                      {target && <span className="min-w-0 truncate font-normal normal-case tracking-normal">· adding to {target.name}</span>}
                    </button>
                  </h2>
                  {ws.nodes.some((n) => n.parentId === null) && (
                    <IconButton size="sm" icon={ArrowDownUp} label="Sort the top level" active={rootMenu !== null} onClick={(e) => setRootMenu(e.currentTarget.getBoundingClientRect())} />
                  )}
                </div>
                {rootMenu && (
                  <Menu
                    anchor={rootMenu}
                    label="Sort the top level"
                    onClose={() => setRootMenu(null)}
                    items={[{ kind: "heading", label: "Sort the top level" }, ...sortMenuItems((mode) => ws.sortFolder(null, mode))]}
                  />
                )}
                <FileTree
                  {...actions}
                  nodes={ws.nodes}
                  parentId={null}
                  activeId={ws.activeId}
                  expanded={expanded}
                  editingId={editingId}
                />
                {ws.nodes.length === 0 && (
                  <div className="px-2 py-4 text-center">
                    <p className="text-sm text-muted">No notes yet.</p>
                    <button type="button" onClick={() => createHere("doc")} className="mt-1 text-sm text-accent underline underline-offset-2 hover:opacity-80">
                      Write your first note
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </nav>

        <div className="px-2 pb-1">
          <button
            type="button"
            onClick={() => setTrashOpen(true)}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            Trash
          </button>
        </div>

        <ProfileMenu user={user} nodes={allNodes} onImport={ws.importNodes} />
        {/* Drag this edge to change the width (computers only). Double-click to go back to the usual width. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Sidebar width"
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          aria-valuenow={sidebarWidth.width}
          tabIndex={0}
          title="Drag to change the width. Double-click to reset."
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            resizeStart.current = { x: e.clientX, width: sidebarWidth.width };
            setResizing(true);
          }}
          onPointerMove={(e) => {
            const start = resizeStart.current;
            if (start) sidebarWidth.change(start.width + e.clientX - start.x);
          }}
          onPointerUp={(e) => endResize(e.clientX)}
          onPointerCancel={() => endResize(null)}
          onDoubleClick={sidebarWidth.reset}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") { e.preventDefault(); sidebarWidth.commit(sidebarWidth.width - 16); }
            else if (e.key === "ArrowRight") { e.preventDefault(); sidebarWidth.commit(sidebarWidth.width + 16); }
            else if (e.key === "Home") { e.preventDefault(); sidebarWidth.reset(); }
          }}
          className={cn(
            "absolute inset-y-0 -right-[2px] z-10 hidden w-[4px] cursor-col-resize touch-none transition-colors hover:bg-accent focus-visible:bg-accent md:block",
            resizing && "bg-accent",
          )}
        />
      </aside>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete?.kind === "folder" ? "Move this folder to the trash?" : "Move this document to the trash?"}
        confirmLabel="Move to trash"
        message={
          pendingDelete?.kind === "folder"
            ? `“${pendingDelete.name || "Untitled"}” and everything inside it will go to the trash. You can restore it from there.`
            : `“${pendingDelete?.name || "Untitled"}” will go to the trash. You can restore it from there.`
        }
        onConfirm={() => {
          if (pendingDelete) ws.remove(pendingDelete.id);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />

      <TrashDialog open={trashOpen} onClose={() => setTrashOpen(false)} onRestored={ws.syncNow} />

      <MoveDialog
        node={moving}
        nodes={ws.nodes}
        onMove={(parentId) => {
          if (moving) moveTo(moving.id, parentId);
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
      />
    </TreeDragProvider>
  );
}
