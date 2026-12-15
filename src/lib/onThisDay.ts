import { isEmptyNote, lines } from "./history/history";
import type { WorkspaceNode } from "./types";
import { templatesFolder } from "./templates/templates";

/** The "On this day" switch (on unless switched off). Kept on this device, like the other display switches. */
export const ON_THIS_DAY_KEY = "noenotes-onthisday";

export function isOnThisDay(storage: Pick<Storage, "getItem"> = localStorage): boolean {
  try { return storage.getItem(ON_THIS_DAY_KEY) !== "0"; } catch { return true; }
}

export function setOnThisDay(on: boolean, storage: Pick<Storage, "setItem"> = localStorage): void {
  try { storage.setItem(ON_THIS_DAY_KEY, on ? "1" : "0"); } catch { /* not remembered */ }
}

export interface Memory {
  node: WorkspaceNode;
  /** How many years ago it was written (1 or more). */
  yearsAgo: number;
  /** The first words of the note. */
  excerpt: string;
}

const EXCERPT = 140;

/** The month and day a note counts as written on. A 29 February note counts as 28 February in years without one. */
function matches(created: Date, today: Date): boolean {
  const cm = created.getMonth();
  const cd = created.getDate();
  if (cm === today.getMonth() && cd === today.getDate()) return true;
  const leapDay = cm === 1 && cd === 29;
  const todayIsFeb28 = today.getMonth() === 1 && today.getDate() === 28;
  const todayLeap = new Date(today.getFullYear(), 1, 29).getMonth() === 1;
  return leapDay && todayIsFeb28 && !todayLeap;
}

/**
 * Notes that were first written on today's date in an earlier year, most recent year first.
 * Empty notes, notes in the Templates folder and sealed notes (which have no text here) are left out. Folders are never listed.
 * Notes written earlier this year, or on other days, never appear, so it stays empty until a year of writing has passed.
 */
export function onThisDay(nodes: WorkspaceNode[], today: Date, limit = 5): Memory[] {
  const templates = templatesFolder(nodes);
  const found: Memory[] = [];
  for (const node of nodes) {
    if (node.kind !== "doc" || node.sealedUntil || (templates && node.parentId === templates.id)) continue;
    if (!node.createdAt) continue;
    const created = new Date(node.createdAt);
    const yearsAgo = today.getFullYear() - created.getFullYear();
    if (yearsAgo < 1 || !matches(created, today)) continue;
    if (isEmptyNote(node.content)) continue;
    const text = lines(node.content).join(" ").replace(/\s+/g, " ").trim();
    found.push({ node, yearsAgo, excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT).trimEnd()}…` : text });
  }
  return found.sort((a, b) => a.yearsAgo - b.yearsAgo || b.node.createdAt - a.node.createdAt).slice(0, limit);
}
