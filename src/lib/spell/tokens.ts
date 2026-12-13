/**
 * Finding the words to spell-check in a piece of text. No editor or browser code, so it can be tested on its own.
 */

export interface Token {
  start: number;
  end: number;
  word: string;
}

/** A word: letters, numbers and marks, with ' or - joining parts (don't, well-known). */
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;
/** Web addresses and email addresses are not words. */
const ADDRESS = /(?:\b(?:https?|ftp):\/\/|\bwww\.)\S+|[^\s@]+@[^\s@]+\.[^\s@]+/giu;
/** A word right next to one of these is part of a tag, a path or a name in code, not a word. */
const GLUE_BEFORE = /[#@/\\_]/;
const GLUE_AFTER = /[/\\_@]/;
const LATIN_WORD = /^\p{Script=Latin}[\p{Script=Latin}\p{M}'’-]*$/u;

/** Replaces addresses with spaces of the same length, so positions stay the same. */
export function maskAddresses(text: string): string {
  return text.replace(ADDRESS, (m) => " ".repeat(m.length));
}

/** True for a word the checker should judge: plain Latin letters, at least two, no capitals after the first letter. */
export function isCheckable(word: string): boolean {
  if (word.length < 2 || !LATIN_WORD.test(word)) return false;
  // iPhone, McDonald, NASA, eBay: capitals inside a word mean a name or an acronym.
  return !/\p{Lu}/u.test(word.slice(1));
}

const LETTER = /[\p{L}\p{N}]/u;

/** Every word in the text that should be checked, with where it starts and ends. */
export function checkableTokens(text: string): Token[] {
  const masked = maskAddresses(text);
  const out: Token[] = [];
  for (const m of masked.matchAll(WORD)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const before = start > 0 ? masked[start - 1] : "";
    const after = end < masked.length ? masked[end] : "";
    if (before && GLUE_BEFORE.test(before)) continue;
    if (after && GLUE_AFTER.test(after)) continue;
    // file.txt and example.com: letters joined by a dot are a name, not two words.
    if (before === "." && start >= 2 && LETTER.test(masked[start - 2])) continue;
    if (after === "." && end + 1 < masked.length && LETTER.test(masked[end + 1])) continue;
    if (/\d/.test(m[0]) || !isCheckable(m[0])) continue;
    out.push({ start, end, word: m[0] });
  }
  return out;
}
