"use client";
import { useState } from "react";
import {
  ArrowDown, ArrowDownAZ, ArrowUp, ArrowUpZA, CalendarArrowDown, CalendarArrowUp, ChevronRight, Ellipsis, FileText, FilePlus,
  Folder, FolderInput, FolderOpen, Lock, Pencil, Pin, Star, Trash2,
} from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import type { SortMode } from "@/lib/order";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/capsule/capsule";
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
  const sealed = !isFolder && Boolean(node.sealedUntil);
  const Icon = isFolder ? (expanded ? FolderOpen : Folder) : sealed ? Lock : FileText;

  const drag = useTreeDragContext();
  const dnd = drag.bindRow(node, { expanded, flat: Boolean(p.flat), editing });
  const at = drag.indicator?.kind === "row" && drag.indicator.targetId === node.id ? drag.indicator.zone : null;
  const indent = 6 + depth * 14;

  const menuItems: MenuItem[] = [
    { kind: "item", label: node.pinned ? "Unpin" : "Pin to top", icon: Pin, onSelect: () => p.onPin(node.id) },
    isFolder
      ? { kind: "item", label: "New document in folder", icon: FilePlus, onSelect: () => p.onAddDoc(node.id) }
      : { kind: "item", label: node.favorite ? "Remove from favorites" : "Add to favorites", icon: Star, onSelect: () => p.onFavorite(node.id) },
    { kind: "item", label: "Rename", icon: Pencil, onSelect: () => p.onStartRename(node.id) },
    { kind: "separator" },
    { kind: "item", label: "Move up", icon: ArrowUp, disabled: !p.canStep(node.id, -1), onSelect: () => p.onStep(node.id, -1) },
    { kind: "item", label: "Move down", icon: ArrowDown, disabled: !p.canStep(node.id, 1), onSelect: () => p.onStep(node.id, 1) },
    { kind: "item", label: "Move to folder…", icon: FolderInput, onSelect: () => p.onMove(node) },
    ...(isFolder
      ? ([{ kind: "separator" }, { kind: "heading", label: "Sort what’s inside" }, ...sortMenuItems((mode) => p.onSort(node.id, mode))] as MenuItem[])
      : []),
    { kind: "separator" },
    { kind: "item", label: "Delete", icon: Trash2, danger: true, onSelect: () => p.onDelete(node) },
  ];

  return (
    <div
      {...dnd}
      className={cn(
        "group relative flex h-8 select-none items-center gap-1 rounded-md pr-1 text-sm transition-colors [-webkit-touch-callout:none] [@media(hover:none)]:h-10",
        at === "inside" ? "bg-accent-soft ring-1 ring-accent" : active ? "bg-raised font-semibold text-ink" : "text-ink hover:bg-hover",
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
          className="min-w-0 flex-1 rounded border border-line-strong bg-paper px-1.5 py-0.5 text-sm outline-none focus:border-accent"
        />
      ) : (
        <button
          type="button"
          onClick={() => (isFolder ? p.onToggle(node.id) : p.onSelect(node))}
          onDoubleClick={() => { if (!sealed) p.onStartRename(node.id); }}
          className="min-w-0 flex-1 truncate text-left [@media(hover:none)]:pr-7"
        >
          {node.name || "Untitled"}
          {sealed && node.sealedUntil && <span className="ml-2 text-xs text-muted">Opens {formatDay(node.sealedUntil)}</span>}
          {p.hint && <span className="ml-2 text-xs text-muted">{p.hint}</span>}
        </button>
      )}

      {node.pinned && !editing && !sealed && (
        <Pin aria-label="Pinned" className="h-3 w-3 shrink-0 text-muted [@media(hover:none)]:mr-6" strokeWidth={1.75} />
      )}

      {/* One "…" button holds every action. It shows when the pointer is over the row (always on touch screens) and fades over the end of the name. */}
      {!editing && !sealed && (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 right-0 flex items-center rounded-r-md bg-gradient-to-l to-transparent pl-6 pr-1 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
            active ? "from-raised via-raised" : "from-hover via-hover",
            menu ? "opacity-100" : "opacity-0",
          )}
          data-no-drag
        >
          <button
            type="button"
            aria-label={`Actions for ${node.name || "Untitled"}`}
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
            className={cn(
              "pointer-events-auto inline-flex h-6 w-6 items-center justify-center rounded-md text-muted transition-colors hover:text-ink",
              menu ? "bg-line text-ink" : "hover:bg-line",
            )}
          >
            <Ellipsis className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      )}
      {menu && <Menu anchor={menu} label={`Actions for ${node.name || "Untitled"}`} items={menuItems} onClose={() => setMenu(null)} />}
    </div>
  );
}
