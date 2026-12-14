import { parseReplies } from "../editor/replies";
import { decodeEntities } from "../export/htmlTree";

/** What a single note contains that the milestones count. Pure code, so it can be tested on its own. */
export interface NoteCounts {
  footnotes: number;
  /** Ids of the notes this note links to (one entry per link). */
  linkIds: string[];
  quotes: number;
  comments: number;
  replies: number;
}

export function countInContent(content: string): NoteCounts {
  const linkIds = [...content.matchAll(/\sdata-note-link="([^"]*)"/g)].map((m) => decodeEntities(m[1])).filter(Boolean);
  // A comment split over several pieces of text appears several times; count it once.
  const commentReplies = new Map<string, number>();
  for (const m of content.matchAll(/<span\b[^>]*\sdata-comment-id="([^"]*)"[^>]*>/g)) {
    const id = decodeEntities(m[1]);
    const rep = /\sdata-replies="([^"]*)"/.exec(m[0]);
    const n = rep ? parseReplies(decodeEntities(rep[1])).length : 0;
    commentReplies.set(id, Math.max(commentReplies.get(id) ?? 0, n));
  }
  return {
    footnotes: (content.match(/data-footnote-id=/g) ?? []).length,
    linkIds,
    quotes: (content.match(/<blockquote\b/g) ?? []).length,
    comments: commentReplies.size,
    replies: [...commentReplies.values()].reduce((a, b) => a + b, 0),
  };
}

/** How many folders a node sits inside, one within another (0 at the top level). */
export function depthOf(id: string, parents: Map<string, string | null>): number {
  let d = 0;
  let cur = parents.get(id) ?? null;
  while (cur && d < 50) { d++; cur = parents.get(cur) ?? null; }
  return d;
}

/** Which of these exact word counts (6, 50, 100, 777) at least one note has. */
export const EXACT_TARGETS = [6, 50, 100, 777] as const;
export const exactCounts = (wordCounts: number[]): number[] => EXACT_TARGETS.filter((t) => wordCounts.includes(t));
