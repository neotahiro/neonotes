/**
 * Column widths, as shares of the table (percent), so a table keeps its proportions on any screen.
 * They are saved in the colwidth attribute TipTap already puts on cells (as parts of 1000).
 * A table nobody has resized has no widths and stays evenly split. No imports, so exports and tests can use it.
 */

export interface CellInfo { colspan: number; rowspan: number; widths: (number | null)[] }

export const MIN_COL_PX = 48;

/** The share of each column, adding up to 100, or null when no width was ever set. */
export function columnShares(rows: CellInfo[][]): number[] | null {
  const known: (number | undefined)[] = [];
  const carried: number[] = []; // rows each column is still covered by a cell from above
  let count = 0;
  for (const row of rows) {
    let col = 0;
    const skip = () => { while ((carried[col] ?? 0) > 0) carried[col++]--; };
    for (const cell of row) {
      skip();
      for (let i = 0; i < Math.max(1, cell.colspan); i++, col++) {
        const w = cell.widths[i];
        if (known[col] === undefined && w && w > 0) known[col] = w;
        if (cell.rowspan > 1) carried[col] = cell.rowspan - 1;
      }
    }
    skip();
    count = Math.max(count, col);
  }
  const set = known.filter((w): w is number => w !== undefined);
  if (!set.length) return null;
  // A column without a width (one just added) gets the average of the others.
  const average = set.reduce((a, b) => a + b, 0) / set.length;
  const all = Array.from({ length: count }, (_, i) => known[i] ?? average);
  const total = all.reduce((a, b) => a + b, 0);
  return all.map((w) => (w / total) * 100);
}

export const evenShares = (count: number): number[] => Array(count).fill(100 / count);

/** Moves the line after column `left` by `delta` percent. Only the two columns beside it change. */
export function moveBoundary(shares: number[], left: number, delta: number, min: number): number[] {
  const a = shares[left];
  const b = shares[left + 1];
  if (a === undefined || b === undefined) return shares;
  // A column already narrower than the minimum isn't forced wider; it just can't get any narrower.
  const minDelta = Math.min(0, min - a); // furthest left the line can go (0 or negative)
  const maxDelta = Math.max(0, b - min); // furthest right it can go (0 or positive)
  const d = Math.max(minDelta, Math.min(delta, maxDelta));
  const next = [...shares];
  next[left] = a + d;
  next[left + 1] = b - d;
  return next;
}

export const percent = (share: number): string => `${Math.round(share * 100) / 100}%`;
