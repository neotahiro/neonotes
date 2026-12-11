/**
 * Finding words in a note. This file has no editor code in it, so it can be tested on its own.
 * It works on the shape of a ProseMirror document (blocks that hold text and other inline things).
 */

export interface FindOptions {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
}

/** A match, as positions in the document. */
export interface Match {
  from: number;
  to: number;
}

/** The little part of a ProseMirror node that the search reads. */
export interface DocNodeLike {
  isTextblock: boolean;
  isText: boolean;
  text?: string | null;
  descendants(callback: (node: DocNodeLike, pos: number) => boolean | void): void;
}

/** More matches than this are not counted or highlighted. */
export const MAX_MATCHES = 5000;

/** Stands in for anything inside a line that is not text (a link to a note, a footnote mark, a line break). */
const OBJECT = "￼";

/** Letters, numbers, marks (such as the signs in Nepali) and underscore count as part of a word. */
const WORD_CHAR = /[\p{L}\p{N}\p{M}_]/u;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function firstChar(text: string): string {
  return Array.from(text.slice(0, 2))[0] ?? "";
}

function lastChar(text: string): string {
  return Array.from(text.slice(-2)).pop() ?? "";
}

/** Finds every match of the query in one piece of text. Matches never overlap. */
export function findInText(text: string, { query, matchCase, wholeWord }: FindOptions): { start: number; end: number }[] {
  if (!query) return [];
  const re = new RegExp(escapeRegExp(query), matchCase ? "gu" : "giu");
  // "Whole word" only checks a side of the query that is itself a letter or number (so "C++" still works).
  const checkStart = wholeWord && WORD_CHAR.test(firstChar(query));
  const checkEnd = wholeWord && WORD_CHAR.test(lastChar(query));
  const found: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const bad =
      (checkStart && start > 0 && WORD_CHAR.test(lastChar(text.slice(0, start)))) ||
      (checkEnd && end < text.length && WORD_CHAR.test(firstChar(text.slice(end))));
    if (bad) {
      re.lastIndex = start + 1;
      continue;
    }
    found.push({ start, end });
    if (found.length >= MAX_MATCHES) break;
  }
  return found;
}

interface Piece {
  /** Where this piece starts and ends in the joined text of the line. */
  start: number;
  end: number;
  /** Where it starts in the document. */
  pos: number;
}

/**
 * Finds every match in the document. Each line (paragraph, heading, table cell...) is searched as a whole,
 * so a word is still found when part of it is bold or has a different colour.
 */
export function collectMatches(doc: DocNodeLike, options: FindOptions): Match[] {
  const out: Match[] = [];
  if (!options.query) return out;

  doc.descendants((block, blockPos) => {
    if (out.length >= MAX_MATCHES) return false;
    if (!block.isTextblock) return true; // lists, tables and quotes hold lines: keep looking inside
    let text = "";
    const pieces: Piece[] = [];
    block.descendants((child, childPos) => {
      const pos = blockPos + 1 + childPos;
      if (child.isText && child.text) {
        pieces.push({ start: text.length, end: text.length + child.text.length, pos });
        text += child.text;
      } else {
        pieces.push({ start: text.length, end: text.length + 1, pos });
        text += OBJECT;
      }
      return false;
    });

    const pieceAt = (i: number) => pieces.find((p) => i >= p.start && i < p.end);
    for (const { start, end } of findInText(text, options)) {
      const first = pieceAt(start);
      const last = pieceAt(end - 1);
      if (!first || !last) continue;
      out.push({ from: first.pos + (start - first.start), to: last.pos + (end - 1 - last.start) + 1 });
      if (out.length >= MAX_MATCHES) break;
    }
    return false;
  });
  return out;
}
