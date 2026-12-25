/**
 * The spell checker: a word list, a personal dictionary and suggestions. No editor or browser code, so it can be
 * tested on its own. The word list is plain text, one word per line, with a leading "!" on words that are valid
 * but should never be suggested. An optional second list holds common words, most common first, used to put
 * the likeliest suggestion at the top.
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

/** Word beginnings that may be joined with a hyphen: pre-monsoon, agro-forestry. */
const PREFIXES = new Set("pre post non anti agro bio geo eco socio micro macro multi inter intra trans semi sub co re de over under cross mid off agri hydro photo neo pseudo meta ex".split(" "));
const VOWELS = "aeiouy";

/** How far apart two words are, counting the usual slips (a vowel, a doubled letter, two letters swapped) as small. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  // A doubled letter, an apostrophe, a vowel or an h is the usual thing to leave out or add.
  const gap = (w: string, i: number) => {
    const c = w[i - 1];
    if (c === "'") return 0.4;
    if (c === w[i - 2] || c === w[i]) return 0.5;
    if (c === "h") return 0.5;
    return VOWELS.includes(c) ? 0.7 : 1;
  };
  for (let i = 1; i <= a.length; i++) d[i][0] = d[i - 1][0] + 1;
  for (let j = 1; j <= b.length; j++) d[0][j] = d[0][j - 1] + 1;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      const swap = x === y ? 0 : VOWELS.includes(x) && VOWELS.includes(y) ? 0.6 : 1;
      let best = Math.min(d[i - 1][j - 1] + swap, d[i - 1][j] + gap(a, i), d[i][j - 1] + gap(b, j));
      if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y) best = Math.min(best, d[i - 2][j - 2] + 0.6);
      d[i][j] = best;
    }
  }
  return d[a.length][b.length];
}

export function createChecker(wordList: string, commonList = ""): Checker {
  const rank = new Map<string, number>();
  for (const w of commonList.split("\n")) if (w) rank.set(w, rank.size);
  /** 1 for the most common words, about 5 for uncommon ones, 7 for words not in the common list. */
  const rarity = (w: string) => { const r = rank.get(w); return r === undefined ? 7 : Math.log10(r + 10); };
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
      return parts.length > 1 && parts.every((p, i) => p.length < 2 || (i < parts.length - 1 && PREFIXES.has(p.toLowerCase())) || isCorrect(p));
    }
    // Alice's, dogs' : the word without its possessive ending.
    if (/'s$/i.test(w) && w.length > 3) return isCorrect(w.slice(0, -2));
    return false;
  };

  const candidates = (low: string, max: number): string[] => {
    const scored = new Map<string, number>();
    let commonNearby = false;
    const consider = (c: string, edits: 1 | 2) => {
      if (scored.has(c) || noSuggest.has(c)) return;
      const written = spelled.get(c);
      if (written === undefined && !personal.has(c)) return;
      let score = distance(low, c) * 2.2 + (personal.has(c) ? 1 : rarity(c));
      if (c[0] !== low[0]) score += 1.5; // the first letter is rarely the wrong one
      if (written !== undefined && written !== c) score += 1; // a name, not an everyday word
      scored.set(c, score);
      if (edits === 1 && (rank.get(c) ?? Infinity) < 2000) commonNearby = true;
    };
    const first = edits1(low);
    for (const c of first) consider(c, 1);
    // Two slips are searched too, unless one slip already leads to a very common word.
    if (!commonNearby && low.length <= MAX_EDIT2_LENGTH && (low.length > 3 || scored.size < max)) {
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
      const found = candidates(low, max);
      if (low === "alot") found.unshift("a lot"); // two words run together
      return found.slice(0, max).map((c) => {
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
