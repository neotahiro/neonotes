import { byDisplayOrder, descendantIds, orderOf } from "./tree";
import type { WorkspaceNode } from "./types";

/**
 * Putting things in order.
 *
 * Every note and folder has a position number. Moving one item only changes that item's number: it is set halfway
 * between its new neighbours. Because only one item changes, moves made on two devices rarely collide, and an item
 * that was never moved keeps its creation time as its position, so old notes stay where they have always been.
 * If many moves squeeze the gaps too small, the folder is quietly renumbered.
 *
 * Numbers handed out by a sort or a renumbering are small (1000, 2000, ...), while creation times are timestamps in
 * the trillions, so a note created afterwards always lands after them, at the end of its folder.
 *
 * Pinned items always stay above unpinned ones, so each folder is really two groups. An item can only be placed
 * inside its own group; pin or unpin it to change groups.
 */

export const GAP = 1000;
/** Below this gap there is not enough room left to split, so the group is renumbered. */
export const MIN_GAP = 0.01;

export type SortMode = "az" | "za" | "newest" | "oldest";

/** Where to put an item: inside this folder (null = top level), just before another item (null = at the end of its group). */
export interface Placement {
  parentId: string | null;
  beforeId: string | null;
}

/** A change to one item. A missing field means "leave as is". */
export interface Patch {
  id: string;
  parentId?: string | null;
  order?: number;
}

const samePin = (a: WorkspaceNode, b: WorkspaceNode) => Boolean(a.pinned) === Boolean(b.pinned);

/** The items in a folder, in display order. */
export function siblingsOf(nodes: WorkspaceNode[], parentId: string | null): WorkspaceNode[] {
  return nodes.filter((n) => n.parentId === parentId).sort(byDisplayOrder);
}

/** Works out the changes needed to put an item at a place. Returns null if that isn't possible, or nothing would change. */
export function planPlacement(nodes: WorkspaceNode[], id: string, to: Placement): Patch[] | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;

  if (to.parentId !== null) {
    const parent = nodes.find((n) => n.id === to.parentId);
    if (!parent || parent.kind !== "folder") return null;
    if (descendantIds(nodes, id).has(to.parentId)) return null; // would put a folder inside itself
  }

  const sibs = siblingsOf(nodes, to.parentId).filter(samePin.bind(null, node));
  const group = sibs.filter((n) => n.id !== id);
  const index = to.beforeId === null ? group.length : group.findIndex((n) => n.id === to.beforeId);
  if (index === -1) return null; // the target is not in this item's group (or not in this folder at all)

  if (node.parentId === to.parentId && sibs.findIndex((n) => n.id === id) === index) return null; // already there

  const prev = group[index - 1];
  const next = group[index];
  const parentPatch = node.parentId === to.parentId ? {} : { parentId: to.parentId };

  let order: number | null;
  if (prev && next) {
    const lo = orderOf(prev);
    const hi = orderOf(next);
    order = hi - lo > MIN_GAP ? (lo + hi) / 2 : null;
  } else if (prev) {
    order = orderOf(prev) + GAP;
  } else if (next) {
    order = orderOf(next) - GAP;
  } else {
    order = 0;
  }

  if (order !== null) return [{ id, ...parentPatch, order }];

  // No room left between the neighbours: give the whole group fresh, evenly spaced positions.
  const lineup = [...group.slice(0, index), node, ...group.slice(index)];
  return lineup.map((n, i) => ({ id: n.id, ...(n.id === id ? parentPatch : {}), order: (i + 1) * GAP }));
}

/** Moves an item one place up (-1) or down (1) within its group. */
export function planStep(nodes: WorkspaceNode[], id: string, direction: -1 | 1): Patch[] | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  const group = siblingsOf(nodes, node.parentId).filter(samePin.bind(null, node));
  const i = group.findIndex((n) => n.id === id);
  const j = i + direction;
  if (i === -1 || j < 0 || j >= group.length) return null;
  // Moving up goes before the item above; moving down goes before the item two places below (or to the end).
  const beforeId = direction === -1 ? group[j].id : (group[j + 1]?.id ?? null);
  return planPlacement(nodes, id, { parentId: node.parentId, beforeId });
}

const byName = (a: WorkspaceNode, b: WorkspaceNode) =>
  (a.name || "Untitled").localeCompare(b.name || "Untitled", undefined, { numeric: true, sensitivity: "base" });

const SORTERS: Record<SortMode, (a: WorkspaceNode, b: WorkspaceNode) => number> = {
  az: (a, b) => byName(a, b) || a.id.localeCompare(b.id),
  za: (a, b) => byName(b, a) || a.id.localeCompare(b.id),
  newest: (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id),
  oldest: (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
};

/** Sorts everything in one folder once. Pinned items stay on top (and are sorted among themselves). */
export function planSort(nodes: WorkspaceNode[], parentId: string | null, mode: SortMode): Patch[] | null {
  const sibs = nodes.filter((n) => n.parentId === parentId);
  const sorted = [...sibs.filter((n) => n.pinned).sort(SORTERS[mode]), ...sibs.filter((n) => !n.pinned).sort(SORTERS[mode])];
  const patches: Patch[] = [];
  sorted.forEach((n, i) => {
    const order = (i + 1) * GAP;
    if (n.order !== order) patches.push({ id: n.id, order });
  });
  // Nothing to do if the folder already shows in exactly this order.
  const current = siblingsOf(nodes, parentId).map((n) => n.id).join();
  return patches.length === 0 || current === sorted.map((n) => n.id).join() ? null : patches;
}

/** Applies changes to the nodes, stamping each changed item as edited so it syncs. */
export function applyPatches(nodes: WorkspaceNode[], patches: Patch[], now: number): WorkspaceNode[] {
  const byId = new Map(patches.map((p) => [p.id, p]));
  return nodes.map((n) => {
    const p = byId.get(n.id);
    if (!p) return n;
    return {
      ...n,
      ...("parentId" in p ? { parentId: p.parentId ?? null } : {}),
      ...(p.order !== undefined ? { order: p.order } : {}),
      updatedAt: now,
    };
  });
}

// ---- dragging -------------------------------------------------------------------------------------------------

export type DropZone = "before" | "after" | "inside";

/** Which part of a row the pointer is over. `fraction` is 0 at the row's top and 1 at its bottom. */
export function zoneFor(kind: WorkspaceNode["kind"], expanded: boolean, fraction: number): DropZone {
  if (kind === "doc") return fraction < 0.5 ? "before" : "after";
  if (expanded) return fraction < 0.3 ? "before" : "inside";
  if (fraction < 0.25) return "before";
  if (fraction > 0.75) return "after";
  return "inside";
}

/** Turns "dropped on this part of this row" into a placement. Returns null when it isn't allowed or wouldn't change anything. */
export function resolveDrop(
  nodes: WorkspaceNode[],
  dragId: string,
  targetId: string,
  zone: DropZone,
  targetExpanded = false,
): { placement: Placement; patches: Patch[] } | null {
  const dragged = nodes.find((n) => n.id === dragId);
  const target = nodes.find((n) => n.id === targetId);
  if (!dragged || !target || dragId === targetId) return null;

  let placement: Placement;
  if (zone === "inside") {
    if (target.kind !== "folder") return null;
    // At the start of the folder if it is open (so it lands right under the row you dropped on), at the end if it is closed.
    const group = siblingsOf(nodes, target.id).filter((n) => n.id !== dragId && samePin(n, dragged));
    placement = { parentId: target.id, beforeId: targetExpanded ? (group[0]?.id ?? null) : null };
  } else if (zone === "before") {
    placement = { parentId: target.parentId, beforeId: target.id };
  } else {
    const group = siblingsOf(nodes, target.parentId).filter((n) => n.id !== dragId && samePin(n, dragged));
    const i = group.findIndex((n) => n.id === targetId);
    if (i === -1) return null;
    placement = { parentId: target.parentId, beforeId: group[i + 1]?.id ?? null };
  }
  const patches = planPlacement(nodes, dragId, placement);
  return patches ? { placement, patches } : null;
}
