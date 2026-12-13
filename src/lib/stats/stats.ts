/**
 * Numbers about a piece of writing. Pure code (no editor or browser), so it can be tested on its own.
 * Words are counted the same way as the count in the top bar: anything between spaces, so Nepali and Hindi work too.
 */

export const READING_WPM = 230;
export const SPEAKING_WPM = 130;

export interface TopWord {
  word: string;
  count: number;
}

export interface Readability {
  score: number;
  label: string;
}

export interface Stats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  /** Words per sentence, one decimal. 0 when there are no sentences. */
  avgSentence: number;
  readingMinutes: number;
  speakingMinutes: number;
  topWords: TopWord[];
  /** Only for English-looking text of some length; null otherwise. */
  readability: Readability | null;
}

const STOP = new Set(
  ("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours " +
    "i'm i've i'll i'd it's that's there's don't doesn't didn't can't won't isn't aren't wasn't weren't he's she's we're they're you're you've you'll let's").split(" "),
);

const LETTER = /\p{L}/gu;
const LATIN = /\p{Script=Latin}/u;

/** Splits text into sentences. A full stop only ends a sentence when a space or the end follows (so 3.5 and e.g.x stay whole). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    for (const part of line.split(/[.!?…।॥]+(?=\s|$)/u)) {
      if (/[\p{L}\p{N}]/u.test(part)) out.push(part.trim());
    }
  }
  return out;
}

export function countWordsIn(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** A rough English syllable count: groups of vowels, minus a silent final "e". */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const stripped = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = stripped.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function readabilityLabel(score: number): string {
  if (score >= 90) return "Very easy";
  if (score >= 80) return "Easy";
  if (score >= 70) return "Fairly easy";
  if (score >= 60) return "Plain English";
  if (score >= 50) return "Fairly difficult";
  if (score >= 30) return "Difficult";
  return "Very difficult";
}

export function topWords(text: string, limit = 10): TopWord[] {
  const counts = new Map<string, number>();
  for (const m of text.toLocaleLowerCase().matchAll(/[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu)) {
    const w = m[0].replace(/’/g, "'");
    if (w.length < 3 || STOP.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

/** `text` has its paragraphs separated by line breaks. */
export function analyze(text: string): Stats {
  const words = countWordsIn(text);
  const sentenceList = splitSentences(text);
  const sentences = sentenceList.length;
  const paragraphs = text.split("\n").filter((l) => l.trim()).length;
  const flat = text.replace(/\n/g, "");
  const letters = text.match(LETTER) ?? [];
  const latinLetters = letters.filter((c) => LATIN.test(c)).length;

  let readability: Readability | null = null;
  if (words >= 30 && sentences > 0 && letters.length > 0 && latinLetters / letters.length >= 0.8) {
    const wordList = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
    const syl = wordList.reduce((s, w) => s + syllables(w), 0);
    const score = 206.835 - 1.015 * (wordList.length / sentences) - 84.6 * (syl / Math.max(1, wordList.length));
    const rounded = Math.round(Math.max(0, Math.min(120, score)));
    readability = { score: rounded, label: readabilityLabel(rounded) };
  }

  return {
    words,
    characters: flat.length,
    charactersNoSpaces: flat.replace(/\s/g, "").length,
    sentences,
    paragraphs,
    avgSentence: sentences ? Math.round((words / sentences) * 10) / 10 : 0,
    readingMinutes: words / READING_WPM,
    speakingMinutes: words / SPEAKING_WPM,
    topWords: topWords(text),
    readability,
  };
}

/** 0.4 becomes "Under 1 min", 3.2 becomes "4 min", 75 becomes "1 h 15 min". */
export function formatMinutes(minutes: number): string {
  if (minutes <= 0) return "0 min";
  if (minutes < 1) return "Under 1 min";
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
