/**
 * Folding a section of a note: its heading stays, everything under it (up to the next heading of the same or a
 * higher level) is hidden. Folding only changes what is shown; the note itself is never touched.
 * Pure code (no editor needed), so it can be tested on its own.
 */

/** The little part of a ProseMirror node that this reads. */
export interface FoldNodeLike {
  type: { name: string };
  attrs: Record<string, unknown>;
  textContent: string;
  nodeSize: number;
}
export interface FoldDocLike {
  forEach(callback: (node: FoldNodeLike, offset: number) => void): void;
}

export interface Block {
  from: number;
  to: number;
  /** 1 to 4 for a heading, 0 for anything else. */
  level: number;
  text: string;
}

/** The note's top-level blocks. Headings inside lists or tables are not foldable. */
export function topBlocks(doc: FoldDocLike): Block[] {
  const out: Block[] = [];
  doc.forEach((node, offset) => {
    const heading = node.type.name === "heading";
    out.push({
      from: offset,
      to: offset + node.nodeSize,
      level: heading ? Math.min(4, Math.max(1, Number(node.attrs.level) || 1)) : 0,
      text: heading ? node.textContent.replace(/\s+/g, " ").trim().slice(0, 120) : "",
    });
  });
  return out;
}

/** A name for each heading that survives edits elsewhere: its level, its words, and which of the same it is. Null for non-headings. */
export function headingKeys(blocks: Block[]): (string | null)[] {
  const seen = new Map<string, number>();
  return blocks.map((b) => {
    if (!b.level) return null;
    const base = `${b.level}:${b.text}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}:${n}`;
  });
}

/** Where a heading's section ends: the index of the first block after it (a later heading of the same or higher level). */
export function sectionEnd(blocks: Block[], i: number): number {
  const level = blocks[i].level;
  let j = i + 1;
  while (j < blocks.length && !(blocks[j].level && blocks[j].level <= level)) j++;
  return j;
}

export interface Foldable {
  /** Index in `blocks`. */
  index: number;
  key: string;
  /** Position of the heading in the note. */
  pos: number;
  folded: boolean;
}

/** The headings that have something under them to fold. */
export function foldables(blocks: Block[], folded: ReadonlySet<string>): Foldable[] {
  const keys = headingKeys(blocks);
  const out: Foldable[] = [];
  blocks.forEach((b, i) => {
    const key = keys[i];
    if (key && sectionEnd(blocks, i) > i + 1) out.push({ index: i, key, pos: b.from, folded: folded.has(key) });
  });
  return out;
}

/** Which blocks are hidden right now, and which folded heading hides each. */
export function hiddenBlocks(blocks: Block[], folded: ReadonlySet<string>): Map<number, number> {
  const hidden = new Map<number, number>();
  for (const f of foldables(blocks, folded)) {
    if (!f.folded) continue;
    const end = sectionEnd(blocks, f.index);
    for (let j = f.index + 1; j < end; j++) if (!hidden.has(j)) hidden.set(j, f.index);
  }
  return hidden;
}

/** The index of the top-level block that contains a position. */
export function blockAt(blocks: Block[], pos: number): number {
  for (let i = 0; i < blocks.length; i++) if (pos >= blocks[i].from && pos <= blocks[i].to) return i;
  return -1;
}

/** The keys of every folded heading whose hidden part contains the position (so they can be opened to show it). */
export function foldsHiding(blocks: Block[], folded: ReadonlySet<string>, pos: number): string[] {
  const at = blockAt(blocks, pos);
  if (at < 0) return [];
  const keys = headingKeys(blocks);
  const out: string[] = [];
  for (const f of foldables(blocks, folded)) {
    if (f.folded && at > f.index && at < sectionEnd(blocks, f.index)) out.push(keys[f.index] as string);
  }
  return out;
}

/** Only the keys that still name a heading with something under it. */
export function pruneKeys(blocks: Block[], folded: ReadonlySet<string>): string[] {
  const live = new Set(foldables(blocks, new Set()).map((f) => f.key));
  return [...folded].filter((k) => live.has(k)).sort();
}
