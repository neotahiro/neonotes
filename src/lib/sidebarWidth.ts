/** How wide the sidebar may be on a computer, in pixels. */
export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 480;
/** The same width the sidebar always had. */
export const SIDEBAR_DEFAULT = 288;

/** Keeps a width between the smallest and largest allowed. */
export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT;
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width)));
}

/** Reads a saved width. Anything that is not a number gives the default. */
export function parseSidebarWidth(saved: string | null): number {
  if (saved === null || saved.trim() === "") return SIDEBAR_DEFAULT;
  const n = Number(saved);
  return Number.isFinite(n) ? clampSidebarWidth(n) : SIDEBAR_DEFAULT;
}
