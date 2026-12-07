/**
 * Keeping the line you are typing clear of the floating toolbar.
 *
 * The editor scrolls just enough to keep the cursor inside the visible writing area. The toolbar floats over the
 * bottom of that area, so we tell the editor how tall the covered strip is, and it scrolls a little earlier.
 */

/** Space left between the cursor line and the toolbar. */
export const CARET_GAP = 14;
/** ProseMirror's own default breathing room when nothing is covering the text. */
export const DEFAULT_MARGIN = 5;
/** Where typewriter scrolling keeps the cursor line, as a fraction of the visible writing height (0 = top). */
export const TYPEWRITER_RATIO = 0.55;

export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The "start scrolling when the cursor gets this close to the edge" distances. Nothing is covered by default. */
export const makeThreshold = (): Sides => ({ top: 0, right: 0, bottom: 0, left: 0 });
/** The "scroll until the cursor is this far from the edge" distances. */
export const makeMargin = (): Sides => ({ top: DEFAULT_MARGIN, right: DEFAULT_MARGIN, bottom: DEFAULT_MARGIN, left: DEFAULT_MARGIN });

/**
 * Tells the editor how much of the bottom of the writing area is covered. The two objects are handed to the editor
 * once and read by it every time it scrolls, so changing them here takes effect straight away.
 */
export function applyCovered(threshold: Sides, margin: Sides, covered: number): void {
  const px = Math.max(0, Math.round(covered));
  threshold.bottom = px;
  margin.bottom = px > 0 ? px + CARET_GAP : DEFAULT_MARGIN;
}

/**
 * How far to scroll (in pixels, positive = down) so the cursor line sits at the typewriter height.
 * Returns 0 for tiny differences, so the page doesn't shimmer.
 */
export function typewriterDelta(o: {
  caretTop: number;
  caretBottom: number;
  boxTop: number;
  boxHeight: number;
  /** The strip at the bottom hidden under the toolbar. */
  covered: number;
  ratio?: number;
}): number {
  const visible = Math.max(0, o.boxHeight - o.covered);
  const target = o.boxTop + visible * (o.ratio ?? TYPEWRITER_RATIO);
  const delta = (o.caretTop + o.caretBottom) / 2 - target;
  return Math.abs(delta) < 3 ? 0 : delta;
}
