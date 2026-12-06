"use client";
import { useState } from "react";
import {
  ArrowDown, ArrowDownAZ, ArrowUp, ArrowUpDown, ArrowUpZA, CalendarArrowDown, CalendarArrowUp, ChevronRight, FileText, FilePlus,
  Folder, FolderInput, FolderOpen, Pencil, Pin, Star, Trash2,
} from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import type { SortMode } from "@/lib/order";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/IconButton";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { useTreeDragContext } from "./treeDrag";

export interface TreeActions {
  onSelect: (node: WorkspaceNode) => void;
  onToggle: (id: string) => void;
  onStartRename: (id: string) => void;
  /** viaEnter is true when the person pressed Enter (as opposed to clicking away). */
  onCommitRename: (id: string, name: string, viaEnter?: boolean) => void;
  onCancelRename: () => void;
  onDelete: (node: WorkspaceNode) => void;
  onFavorite: (id: string) => void;
  onPin: (id: string) => void;
  onAddDoc: (parentId: string) => void;
  onMove: (node: WorkspaceNode) => void;
  /** Moves an item one place up or down among its neighbours. */
  onStep: (id: string, direction: -1 | 1) => void;
  /** Whether there is room to move that way (used to grey out the menu entry). */
  canStep: (id: string, direction: -1 | 1) => boolean;
  /** Sorts what is inside a folder (null = the top level) once. */
  onSort: (parentId: string | null, mode: SortMode) => void;
}

interface TreeRowProps extends TreeActions {
  node: WorkspaceNode;
  depth: number;
  active: boolean;
  expanded: boolean;
  editing: boolean;
  hint?: string;
  /** A row in a flat list (favourites): draggable, but not a place to drop. */
  flat?: boolean;
}

const reveal =
  "flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100";

/** The four ways to sort a folder, as menu entries. */
export function sortMenuItems(onPick: (mode: SortMode) => void): MenuItem[] {
  return [
    { kind: "item", label: "A to Z", icon: ArrowDownAZ, onSelect: () => onPick("az") },
    { kind: "item", label: "Z to A", icon: ArrowUpZA, onSelect: () => onPick("za") },
    { kind: "item", label: "Newest first", icon: CalendarArrowDown, onSelect: () => onPick("newest") },
    { kind: "item", label: "Oldest first", icon: CalendarArrowUp, onSelect: () => onPick("oldest") },
  ];
}

export function TreeRow(p: TreeRowProps) {
  const { node, depth, active, expanded, editing } = p;
  const isFolder = node.kind === "folder";
  const [draft, setDraft] = useState(node.name);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const Icon = isFolder ? (expanded ? FolderOpen : Folder) : FileText;

  const drag = useTreeDragContext();
  const dnd = drag.bindRow(node, { expanded, flat: Boolean(p.flat), editing });
  const at = drag.indicator?.kind === "row" && drag.indicator.targetId === node.id ? drag.indicator.zone : null;
  const indent = 6 + depth * 14;

  const menuItems: MenuItem[] = [
    { kind: "item", label: "Move up", icon: ArrowUp, disabled: !p.canStep(node.id, -1), onSelect: () => p.onStep(node.id, -1) },
    { kind: "item", label: "Move down", icon: ArrowDown, disabled: !p.canStep(node.id, 1), onSelect: () => p.onStep(node.id, 1) },
    { kind: "item", label: "Move to folder…", icon: FolderInput, onSelect: () => p.onMove(node) },
    ...(isFolder
      ? ([{ kind: "separator" }, { kind: "heading", label: "Sort what’s inside" }, ...sortMenuItems((mode) => p.onSort(node.id, mode))] as MenuItem[])
      : []),
  ];

  return (
    <div
      {...dnd}
      className={cn(
        "group relative flex h-8 select-none items-center gap-1 rounded-md pr-1 text-sm transition-colors [-webkit-touch-callout:none]",
        at === "inside" ? "bg-accent-soft ring-1 ring-accent" : active ? "bg-accent-soft text-ink" : "text-ink hover:bg-hover",
        drag.draggingId === node.id && "opacity-40",
      )}
      style={{ paddingLeft: indent }}
    >
      {at === "before" && <div aria-hidden className="pointer-events-none absolute right-1 top-0 z-10 h-0.5 -translate-y-1/2 rounded-full bg-accent" style={{ left: indent }} />}
      {at === "after" && <div aria-hidden className="pointer-events-none absolute bottom-0 right-1 z-10 h-0.5 translate-y-1/2 rounded-full bg-accent" style={{ left: indent }} />}

      {isFolder ? (
        <button
          type="button"
          aria-label={expanded ? "Collapse folder" : "Expand folder"}
          onClick={() => p.onToggle(node.id)}
          className="flex h-5 w-4 shrink-0 items-center justify-center text-muted"
        >
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-90")} />
        </button>
      ) : (
        <span className="w-4 shrink-0" />
      )}
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-accent" : "text-muted")} strokeWidth={1.75} />

      {editing ? (
        <input
          autoFocus
          value={draft}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => p.onCommitRename(node.id, draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") p.onCommitRename(node.id, draft, true);
            if (e.key === "Escape") p.onCancelRename();
          }}
          className="min-w-0 flex-1 rounded border border-line bg-paper px-1.5 py-0.5 text-sm outline-none focus:border-accent"
        />
      ) : (
        <button
          type="button"
          onClick={() => (isFolder ? p.onToggle(node.id) : p.onSelect(node))}
          onDoubleClick={() => p.onStartRename(node.id)}
          className="min-w-0 flex-1 truncate text-left"
        >
          {node.name || "Untitled"}
          {p.hint && <span className="ml-2 text-xs text-muted">{p.hint}</span>}
        </button>
      )}

      {node.pinned && !editing && (
        <Pin aria-label="Pinned" className="h-3 w-3 shrink-0 text-muted group-hover:hidden group-focus-within:hidden [@media(hover:none)]:hidden" strokeWidth={1.75} />
      )}

      {!editing && (
        <div className={reveal} data-no-drag>
          <IconButton size="sm" icon={Pin} label={node.pinned ? "Unpin" : "Pin to top"} active={Boolean(node.pinned)} onClick={() => p.onPin(node.id)} />
          {isFolder ? (
            <IconButton size="sm" icon={FilePlus} label="New document in folder" onClick={() => p.onAddDoc(node.id)} />
          ) : (
            <IconButton
              size="sm"
              icon={Star}
              label={node.favorite ? "Remove from favorites" : "Add to favorites"}
              active={node.favorite}
              onClick={() => p.onFavorite(node.id)}
            />
          )}
          <IconButton
            size="sm"
            icon={ArrowUpDown}
            label="Move and arrange"
            active={menu !== null}
            onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
          />
          <IconButton size="sm" icon={Pencil} label="Rename" onClick={() => p.onStartRename(node.id)} />
          <IconButton size="sm" icon={Trash2} label="Delete" onClick={() => p.onDelete(node)} />
        </div>
      )}
      {menu && <Menu anchor={menu} label="Move and arrange" items={menuItems} onClose={() => setMenu(null)} />}
    </div>
  );
}
