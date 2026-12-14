export const MAX_COMMENT_LENGTH = 2000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
export const MAX_REPLIES = 50;

/** A reply under a comment: your own follow-up note. */
export interface Reply {
  id: string;
  text: string;
  created: number;
}

/** Reads replies from their stored form (JSON in the page), ignoring anything malformed. */
export function parseReplies(raw: unknown): Reply[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  const out: Reply[] = [];
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const { id, text, created } = r as Record<string, unknown>;
    if (typeof id !== "string" || !ID_PATTERN.test(id) || typeof text !== "string" || !text.trim()) continue;
    out.push({ id, text: text.slice(0, MAX_COMMENT_LENGTH), created: typeof created === "number" && Number.isFinite(created) ? created : 0 });
    if (out.length >= MAX_REPLIES) break;
  }
  return out;
}
