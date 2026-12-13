/** The headings of a note, for the Outline tool. Pure code (no editor needed), so it can be tested on its own. */

export interface Heading {
  /** 1 to 4. */
  level: number;
  text: string;
  /** Where the heading starts in the note. */
  pos: number;
}

/** The little part of a ProseMirror node that this reads. */
export interface OutlineNodeLike {
  type: { name: string };
  attrs: Record<string, unknown>;
  textContent: string;
  descendants(callback: (node: OutlineNodeLike, pos: number) => boolean | void): void;
}

export function collectHeadings(doc: OutlineNodeLike): Heading[] {
  const out: Heading[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return true;
    const text = node.textContent.replace(/\s+/g, " ").trim();
    const level = Math.min(4, Math.max(1, Number(node.attrs.level) || 1));
    if (text) out.push({ level, text, pos });
    return false;
  });
  return out;
}

export function sameHeadings(a: Heading[], b: Heading[]): boolean {
  return a.length === b.length && a.every((h, i) => h.pos === b[i].pos && h.level === b[i].level && h.text === b[i].text);
}

/** Which heading the cursor is under: the last one that starts at or before it. -1 when the cursor is above them all. */
export function currentHeading(headings: Heading[], caret: number): number {
  let found = -1;
  for (let i = 0; i < headings.length; i++) {
    if (headings[i].pos <= caret) found = i;
    else break;
  }
  return found;
}

/**
 * How far in to draw each heading. The smallest level used in the note sits at the left edge, so a note that
 * only uses H2 and H3 still looks tidy. A level that skips (H1 then H3) is drawn one step in, not two.
 */
export function indentSteps(headings: Heading[]): number[] {
  const stack: number[] = [];
  return headings.map((h) => {
    while (stack.length && stack[stack.length - 1] >= h.level) stack.pop();
    stack.push(h.level);
    return stack.length - 1;
  });
}
