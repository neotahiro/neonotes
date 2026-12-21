import type { Source } from "./source";

/** Finding a source by typing a few letters of an author, a title or a year. Used by the "@" menu. */

const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * The sources that match every word typed, best matches first: the first author's surname starting with the word,
 * then another author, then given names, then anything else (title, journal, year, short name). Sources that match equally keep their order.
 */
export function filterSources(list: Source[], query: string, limit = 8): Source[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list.slice(0, limit);
  const scored: { s: Source; score: number; at: number }[] = [];
  list.forEach((s, at) => {
    const families = s.authors.map((a) => fold(a.family));
    const starts = (f: string, w: string) => f.startsWith(w) || f.split(/[\s-]+/).some((p) => p.startsWith(w));
    const people = s.authors.map((a) => fold(`${a.family} ${a.given}`)).join(" ");
    const rest = fold([s.title, s.container, s.site, s.publisher, s.abbr ?? "", s.year, s.number].join(" "));
    let score = 0;
    for (const w of words) {
      if (families[0] !== undefined && starts(families[0], w)) score += 0; // the first author: the best match
      else if (families.some((f) => starts(f, w))) score += 1;
      else if (people.includes(w)) score += 2;
      else if (rest.includes(w)) score += 3;
      else return;
    }
    scored.push({ s, score, at });
  });
  scored.sort((x, y) => x.score - y.score || x.at - y.at);
  return scored.slice(0, limit).map((x) => x.s);
}
