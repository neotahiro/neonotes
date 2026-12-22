/** The items in the "/" menu, and how typing narrows them. No editor needed, so this can be tested on its own. */

export type SlashId =
  | "h1" | "h2" | "h3" | "paragraph"
  | "bullet" | "numbered" | "checklist"
  | "quote" | "divider" | "code" | "table"
  | "picture" | "notelink" | "symbol";

export interface SlashItem {
  id: SlashId;
  label: string;
  hint: string;
  /** Other words people might type to find it. */
  keywords: string[];
}

export const SLASH_ITEMS: SlashItem[] = [
  { id: "h1", label: "Heading 1", hint: "Big section title", keywords: ["title", "h1", "heading", "large"] },
  { id: "h2", label: "Heading 2", hint: "Medium section title", keywords: ["subtitle", "h2", "heading", "medium"] },
  { id: "h3", label: "Heading 3", hint: "Small section title", keywords: ["h3", "heading", "small"] },
  { id: "paragraph", label: "Paragraph", hint: "Plain text", keywords: ["text", "normal", "body"] },
  { id: "bullet", label: "Bullet list", hint: "A simple list", keywords: ["ul", "unordered", "points", "list"] },
  { id: "numbered", label: "Numbered list", hint: "A list with numbers", keywords: ["ol", "ordered", "steps", "list"] },
  { id: "checklist", label: "Checklist", hint: "Tick things off", keywords: ["todo", "task", "check", "checkbox", "list"] },
  { id: "quote", label: "Quote", hint: "Set a passage apart", keywords: ["blockquote", "citation"] },
  { id: "divider", label: "Divider", hint: "A line between parts", keywords: ["hr", "line", "separator", "rule", "break"] },
  { id: "code", label: "Code block", hint: "Fixed-width text", keywords: ["pre", "snippet", "monospace"] },
  { id: "table", label: "Table", hint: "3 × 3 grid", keywords: ["grid", "rows", "columns"] },
  { id: "picture", label: "Picture", hint: "Add a picture from this device", keywords: ["image", "photo", "img"] },
  { id: "symbol", label: "Symbol", hint: "Math, science, currency, special characters", keywords: ["special", "character", "math", "currency", "greek", "omega", "euro", "arrow", "emoji"] },
  { id: "notelink", label: "Link to note", hint: "Link to another note", keywords: ["wiki", "reference", "[["] },
];

/** The page-wide signal that opens the symbol picker (sent by the "/symbol" command, heard by the toolbar). */
export const OPEN_SYMBOLS = "noenotes-open-symbols";

const norm = (s: string) => s.normalize("NFC").toLocaleLowerCase().trim();

/**
 * The items that match what was typed after the "/". An empty query gives everything.
 * Best matches first: the name starts with it, then a word in the name does, then another word for it.
 */
export function filterSlash(query: string, opts: { inTable?: boolean } = {}): SlashItem[] {
  const q = norm(query);
  const pool = opts.inTable ? SLASH_ITEMS.filter((i) => i.id !== "table") : SLASH_ITEMS;
  if (!q) return pool;
  const scored: { item: SlashItem; score: number; at: number }[] = [];
  pool.forEach((item, at) => {
    const label = norm(item.label);
    let score = 0;
    if (label.startsWith(q)) score = 4;
    else if (label.split(/\s+/).some((w) => w.startsWith(q))) score = 3;
    else if (item.keywords.some((k) => norm(k).startsWith(q))) score = 2;
    else if (label.includes(q) || item.keywords.some((k) => norm(k).includes(q))) score = 1;
    if (score) scored.push({ item, score, at });
  });
  return scored.sort((a, b) => b.score - a.score || a.at - b.at).map((s) => s.item);
}
