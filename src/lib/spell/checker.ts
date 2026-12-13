/**
 * The spell checker: a word list, a personal dictionary and suggestions. No editor or browser code, so it can be
 * tested on its own. The word list is plain text, one word per line, with a leading "!" on words that are valid
 * but should never be suggested.
 */

export interface Checker {
  isCorrect(word: string): boolean;
  /** The best few replacements for a misspelled word, best first. */
  suggest(word: string, max?: number): string[];
  /** Replaces the personal dictionary. */
  setPersonal(words: Iterable<string>): void;
  /** Accepts a word for the rest of this session. */
  ignore(word: string): void;
}

const norm = (w: string) => w.replace(/’/g, "'");
const lower = (w: string) => norm(w).toLocaleLowerCase("en");
const isCapitalised = (w: string) => w.length > 1 && w[0] !== w[0].toLowerCase() && w.slice(1) === w.slice(1).toLowerCase();
const capitalise = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);

const LETTERS = "abcdefghijklmnopqrstuvwxyz'".split("");
const MAX_EDIT2_LENGTH = 16;

function edits1(word: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= word.length; i++) {
    const left = word.slice(0, i);
    const right = word.slice(i);
    if (right) out.add(left + right.slice(1)); // delete
    if (right.length > 1) out.add(left + right[1] + right[0] + right.slice(2)); // swap
    for (const c of LETTERS) {
      if (right) out.add(left + c + right.slice(1)); // replace
      out.add(left + c + right); // insert
    }
  }
  out.delete(word);
  return out;
}

export function createChecker(wordList: string): Checker {
  const exact = new Set<string>();
  /** lower-case form -> how it is normally written (Paris, not paris) */
  const spelled = new Map<string, string>();
  const noSuggest = new Set<string>();
  for (const raw of wordList.split("\n")) {
    if (!raw) continue;
    const hidden = raw[0] === "!";
    const w = norm(hidden ? raw.slice(1) : raw).trim();
    if (!w) continue;
    exact.add(w);
    const l = w.toLocaleLowerCase("en");
    const had = spelled.get(l);
    // Prefer an all-lower-case entry (a common word) over a capitalised one (a name).
    if (had === undefined || (had !== l && w === l)) spelled.set(l, w);
    if (hidden) noSuggest.add(l);
  }
  let personal = new Set<string>();
  const ignored = new Set<string>();

  const known = (w: string): boolean => {
    if (exact.has(w)) return true;
    const l = w.toLocaleLowerCase("en");
    if (isCapitalised(w) && exact.has(l)) return true;
    return false;
  };

  const isCorrect = (word: string): boolean => {
    const w = norm(word);
    if (!w) return true;
    const l = lower(w);
    if (personal.has(l) || ignored.has(l)) return true;
    if (known(w)) return true;
    if (w.includes("-")) {
      const parts = w.split("-").filter(Boolean);
      return parts.length > 1 && parts.every((p) => p.length < 2 || isCorrect(p));
    }
    // Alice's, dogs' : the word without its possessive ending.
    if (/'s$/i.test(w) && w.length > 3) return isCorrect(w.slice(0, -2));
    return false;
  };

  const candidates = (low: string, max: number): string[] => {
    const scored = new Map<string, number>();
    const consider = (c: string, distance: 1 | 2) => {
      if (scored.has(c) || noSuggest.has(c)) return;
      if (!spelled.has(c) && !personal.has(c)) return;
      let score = distance === 1 ? 0 : 10;
      if (c[0] !== low[0]) score += 0.6;
      if (c.length === low.length) score -= 0.2;
      // two neighbouring letters swapped (teh -> the) is the commonest slip
      if (c.length === low.length && distance === 1) {
        for (let i = 0; i < c.length - 1; i++) {
          if (c[i] === low[i + 1] && c[i + 1] === low[i] && c.slice(0, i) === low.slice(0, i) && c.slice(i + 2) === low.slice(i + 2)) score -= 0.5;
        }
      }
      score += Math.abs(c.length - low.length) * 0.1;
      scored.set(c, score);
    };
    const first = edits1(low);
    for (const c of first) consider(c, 1);
    if (scored.size < max && low.length <= MAX_EDIT2_LENGTH) {
      for (const e of first) for (const c of edits1(e)) if (c !== low) consider(c, 2);
    }
    return [...scored.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, max).map(([c]) => c);
  };

  return {
    isCorrect,
    suggest(word, max = 5) {
      const w = norm(word);
      const low = lower(w);
      if (!low || low.length > 40) return [];
      const shout = w.length > 1 && w === w.toUpperCase();
      return candidates(low, max).map((c) => {
        const written = spelled.get(c) ?? c;
        if (shout) return written.toUpperCase();
        // Keep a capital at the start if the word had one; a name (Paris) keeps its own.
        return isCapitalised(w) || written !== c ? (written !== c ? written : capitalise(c)) : c;
      });
    },
    setPersonal(words) {
      personal = new Set([...words].map(lower).filter(Boolean));
    },
    ignore(word) {
      ignored.add(lower(word));
    },
  };
}
