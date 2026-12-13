import { checkableTokens } from "./tokens";
import type { Checker } from "./checker";

/** The little part of a ProseMirror node that the spell checker reads. */
export interface SpellNodeLike {
  isTextblock: boolean;
  isText: boolean;
  text?: string | null;
  type: { name: string; spec?: { code?: boolean } };
  marks?: readonly { type: { name: string } }[];
  descendants(callback: (node: SpellNodeLike, pos: number) => boolean | void): void;
}

export interface Misspelling {
  from: number;
  to: number;
  word: string;
}

/** More than this many are not marked (a pasted wall of non-English text, say). */
export const MAX_ERRORS = 1500;

const OBJECT = "￼";
/** Text with these marks is skipped: code, and links (their text is often an address or a name). */
const SKIPPED_MARKS = new Set(["code", "link"]);

/**
 * Every misspelled word in the document, as positions. Each line is read as a whole, so a word that is partly
 * bold is still one word. `caret` is where the cursor is while typing: the word being typed is not marked yet.
 */
export function findMisspellings(doc: SpellNodeLike, checker: Checker, caret: number | null = null): Misspelling[] {
  const out: Misspelling[] = [];
  doc.descendants((block, blockPos) => {
    if (out.length >= MAX_ERRORS) return false;
    if (!block.isTextblock) return true;
    if (block.type.spec?.code) return false;
    let text = "";
    const pieces: { start: number; end: number; pos: number }[] = [];
    block.descendants((child, childPos) => {
      const pos = blockPos + 1 + childPos;
      if (child.isText && child.text) {
        const skipped = child.marks?.some((m) => SKIPPED_MARKS.has(m.type.name));
        pieces.push({ start: text.length, end: text.length + child.text.length, pos });
        text += skipped ? " ".repeat(child.text.length) : child.text;
      } else {
        pieces.push({ start: text.length, end: text.length + 1, pos });
        text += OBJECT;
      }
      return false;
    });
    const pieceAt = (i: number) => pieces.find((p) => i >= p.start && i < p.end);
    for (const t of checkableTokens(text)) {
      if (checker.isCorrect(t.word)) continue;
      const first = pieceAt(t.start);
      const last = pieceAt(t.end - 1);
      if (!first || !last) continue;
      const from = first.pos + (t.start - first.start);
      const to = last.pos + (t.end - 1 - last.start) + 1;
      if (caret !== null && caret >= from && caret <= to) continue;
      out.push({ from, to, word: t.word });
      if (out.length >= MAX_ERRORS) break;
    }
    return false;
  });
  return out;
}
