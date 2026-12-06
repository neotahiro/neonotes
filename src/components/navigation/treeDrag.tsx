"use client";
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type DragEvent, type HTMLAttributes, type MouseEvent, type TouchEvent as ReactTouchEvent,
} from "react";
import { createPortal } from "react-dom";
import { planPlacement, resolveDrop, zoneFor, type DropZone, type Placement } from "@/lib/order";
import type { WorkspaceNode } from "@/lib/types";

export const DRAG_TYPE = "application/x-noenotes-id";

/** How long to hold a finger on a row before it lifts. */
export const LONG_PRESS_MS = 450;
/** Moving the finger this far before then means you are scrolling, not dragging. */
const MOVE_SLOP = 10;
const EDGE = 56;
const SCROLL_SPEED = 14;

/** Where the dragged item would land: a line above or below a row, a folder to go inside, or the top level. */
export type Indicator = { kind: "row"; targetId: string; zone: DropZone } | { kind: "root" };

interface Ghost {
  x: number;
  y: number;
  label: string;
}

export interface RowOptions {
  expanded: boolean;
  /** A row in a flat list (favourites): it can be dragged, but nothing can be dropped relative to it. */
  flat: boolean;
  editing: boolean;
}

type RowProps = HTMLAttributes<HTMLElement> & { draggable?: boolean; [key: `data-${string}`]: string | undefined };

export interface TreeDrag {
  draggingId: string | null;
  indicator: Indicator | null;
  ghost: Ghost | null;
  /** Everything a row needs to be dragged, and to be dropped on. */
  bindRow: (node: WorkspaceNode, options: RowOptions) => RowProps;
  /** For the "Documents" heading, which is where you drop things to take them out of a folder. */
  rootProps: RowProps;
}

const idle: TreeDrag = { draggingId: null, indicator: null, ghost: null, bindRow: () => ({}), rootProps: {} };
const TreeDragContext = createContext<TreeDrag>(idle);
export const TreeDragProvider = TreeDragContext.Provider;
export const useTreeDragContext = () => useContext(TreeDragContext);

interface Options {
  nodes: WorkspaceNode[];
  expanded: Set<string>;
  /** Puts the item at the place. Returns false if that isn't possible. */
  place: (id: string, to: Placement) => boolean;
}

const sameIndicator = (a: Indicator | null, b: Indicator | null) =>
  a === b || (a !== null && b !== null && a.kind === b.kind && (a.kind === "root" || (b.kind === "row" && a.targetId === b.targetId && a.zone === b.zone)));

/**
 * Dragging in the sidebar. With a mouse it uses the browser's own drag and drop. On a touch screen you press and hold
 * a row until it lifts (a short buzz), then slide it; scrolling still works as long as you don't hold first.
 */
export function useTreeDrag({ nodes, expanded, place }: Options): TreeDrag {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [indicator, setIndicatorState] = useState<Indicator | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [coarse, setCoarse] = useState(false);

  // The latest values, readable from event handlers that outlive a render.
  const live = useRef({ nodes, expanded, place, dragging: null as string | null, indicator: null as Indicator | null, touching: false });
  live.current.nodes = nodes;
  live.current.expanded = expanded;
  live.current.place = place;

  useEffect(() => {
    setCoarse(window.matchMedia?.("(pointer: coarse)").matches ?? false);
  }, []);

  const setIndicator = useCallback((next: Indicator | null) => {
    if (sameIndicator(live.current.indicator, next)) return;
    live.current.indicator = next;
    setIndicatorState(next);
  }, []);

  /** What dropping here would do, given the element under the pointer and how far down the row it is. */
  const evaluate = useCallback((dragId: string, el: Element | null, clientY: number): Indicator | null => {
    const { nodes: list, expanded: open } = live.current;
    const row = el?.closest?.<HTMLElement>("[data-row-id]") ?? null;
    if (row) {
      if (row.dataset.rowFlat) return null;
      const id = row.dataset.rowId!;
      const rect = row.getBoundingClientRect();
      const fraction = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
      const zone = zoneFor(row.dataset.rowKind === "folder" ? "folder" : "doc", open.has(id), Math.min(1, Math.max(0, fraction)));
      return resolveDrop(list, dragId, id, zone, open.has(id)) ? { kind: "row", targetId: id, zone } : null;
    }
    if (el?.closest?.("[data-root-drop]")) {
      return planPlacement(list, dragId, { parentId: null, beforeId: null }) ? { kind: "root" } : null;
    }
    return null;
  }, []);

  const finish = useCallback((dragId: string, at: Indicator | null) => {
    const { nodes: list, expanded: open, place: put } = live.current;
    if (at?.kind === "root") put(dragId, { parentId: null, beforeId: null });
    else if (at?.kind === "row") {
      const result = resolveDrop(list, dragId, at.targetId, at.zone, open.has(at.targetId));
      if (result) put(dragId, result.placement);
    }
  }, []);

  const end = useCallback(() => {
    live.current.dragging = null;
    setDraggingId(null);
    setIndicator(null);
    setGhost(null);
  }, [setIndicator]);

  // ---- touch: press and hold, then slide
  const startTouch = useCallback(
    (node: WorkspaceNode, e: ReactTouchEvent<HTMLElement>) => {
      if (e.touches.length !== 1) return;
      if ((e.target as HTMLElement).closest?.("[data-no-drag]")) return;
      const first = e.touches[0];
      const startX = first.clientX;
      const startY = first.clientY;
      let last = { x: startX, y: startY };
      let dragging = false;
      let speed = 0;
      let frame = 0;
      const scroller = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-tree-scroll]");
      live.current.touching = true;

      const refresh = () => setIndicator(evaluate(node.id, document.elementFromPoint(last.x, last.y), last.y));

      const loop = () => {
        if (!dragging) return;
        if (speed && scroller) {
          scroller.scrollTop += speed;
          refresh();
        }
        frame = requestAnimationFrame(loop);
      };

      const timer = window.setTimeout(() => {
        dragging = true;
        live.current.dragging = node.id;
        setDraggingId(node.id);
        setGhost({ x: last.x, y: last.y, label: node.name || "Untitled" });
        try { navigator.vibrate?.(15); } catch { /* no vibration available */ }
        refresh();
        frame = requestAnimationFrame(loop);
      }, LONG_PRESS_MS);

      function stop() {
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
        document.removeEventListener("touchmove", move);
        document.removeEventListener("touchend", up);
        document.removeEventListener("touchcancel", cancel);
        // The browser can still send a contextmenu event just after the finger lifts.
        window.setTimeout(() => { live.current.touching = false; }, 400);
      }
      function move(ev: TouchEvent) {
        const t = ev.touches[0];
        if (!t) return;
        last = { x: t.clientX, y: t.clientY };
        if (!dragging) {
          if (Math.hypot(last.x - startX, last.y - startY) > MOVE_SLOP) stop(); // it's a scroll
          return;
        }
        if (ev.cancelable) ev.preventDefault(); // keep the list from scrolling under the finger
        setGhost({ x: last.x, y: last.y, label: node.name || "Untitled" });
        refresh();
        if (scroller) {
          const box = scroller.getBoundingClientRect();
          speed = last.y < box.top + EDGE ? -SCROLL_SPEED : last.y > box.bottom - EDGE ? SCROLL_SPEED : 0;
        }
      }
      function up(ev: TouchEvent) {
        const wasDragging = dragging;
        const at = live.current.indicator;
        stop();
        if (!wasDragging) return;
        if (ev.cancelable) ev.preventDefault(); // so the lift isn't also taken as a tap on the row
        end();
        finish(node.id, at);
      }
      function cancel() {
        const wasDragging = dragging;
        stop();
        if (wasDragging) end();
      }

      document.addEventListener("touchmove", move, { passive: false });
      document.addEventListener("touchend", up, { passive: false });
      document.addEventListener("touchcancel", cancel);
    },
    [end, evaluate, finish, setIndicator],
  );

  // ---- mouse: the browser's drag and drop
  const dropHandlers = useCallback(
    (leave: (e: DragEvent<HTMLElement>) => void): RowProps => ({
      onDragOver: (e: DragEvent<HTMLElement>) => {
        const id = live.current.dragging;
        if (!id || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
        const at = evaluate(id, e.currentTarget, e.clientY);
        setIndicator(at);
        if (at) {
          e.preventDefault(); // this is a place you can drop
          e.dataTransfer.dropEffect = "move";
        }
      },
      onDragLeave: leave,
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        const id = live.current.dragging ?? e.dataTransfer.getData(DRAG_TYPE);
        const at = id ? evaluate(id, e.currentTarget, e.clientY) : null;
        end();
        if (id) finish(id, at);
      },
    }),
    [end, evaluate, finish, setIndicator],
  );

  const bindRow = useCallback(
    (node: WorkspaceNode, o: RowOptions): RowProps => {
      const props: RowProps = {
        "data-row-id": node.id,
        "data-row-kind": node.kind,
        ...(o.flat ? { "data-row-flat": "true" } : {}),
        draggable: !o.editing && !coarse,
        onDragStart: (e: DragEvent<HTMLElement>) => {
          if (o.editing) return;
          e.dataTransfer.setData(DRAG_TYPE, node.id);
          e.dataTransfer.effectAllowed = "move";
          live.current.dragging = node.id;
          // Dimming the row in the same moment can cancel the drag in some browsers.
          window.setTimeout(() => { if (live.current.dragging === node.id) setDraggingId(node.id); }, 0);
        },
        onDragEnd: end,
        onTouchStart: o.editing ? undefined : (e: ReactTouchEvent<HTMLElement>) => startTouch(node, e),
        onContextMenu: (e: MouseEvent<HTMLElement>) => { if (live.current.touching) e.preventDefault(); },
      };
      if (!o.flat) {
        Object.assign(
          props,
          dropHandlers((e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              const at = live.current.indicator;
              if (at?.kind === "row" && at.targetId === node.id) setIndicator(null);
            }
          }),
        );
      }
      return props;
    },
    [coarse, dropHandlers, end, setIndicator, startTouch],
  );

  const rootProps: RowProps = {
    "data-root-drop": "true",
    ...dropHandlers((e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null) && live.current.indicator?.kind === "root") setIndicator(null);
    }),
  };

  return { draggingId, indicator, ghost, bindRow, rootProps };
}

/** The floating label that follows your finger while you drag on a touch screen. */
export function DragGhost({ ghost }: { ghost: Ghost | null }) {
  if (!ghost) return null;
  return createPortal(
    <div
      style={{ left: ghost.x + 14, top: ghost.y - 18 }}
      className="pointer-events-none fixed z-50 max-w-[60vw] truncate rounded-md border border-line bg-paper px-2.5 py-1 text-sm shadow-lg"
    >
      {ghost.label}
    </div>,
    document.body,
  );
}
