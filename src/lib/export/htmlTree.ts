/**
 * A small reader for the HTML that the editor saves. It turns the text into a tree so exports can walk it.
 * It needs no browser, so it can be tested on its own. It understands tags, attributes, text, entities and comments,
 * which is all the editor produces.
 */

export interface ElementNode {
  type: "element";
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}
export interface TextNode {
  type: "text";
  text: string;
}
export type HtmlNode = ElementNode | TextNode;

const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "col", "wbr"]);
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

const ATTR = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

export function parseHtml(html: string): HtmlNode[] {
  const root: ElementNode = { type: "element", tag: "#root", attrs: {}, children: [] };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  const pushText = (raw: string) => {
    if (raw) top().children.push({ type: "text", text: decodeEntities(raw) });
  };

  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      pushText(html.slice(i));
      break;
    }
    pushText(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const gt = findTagEnd(html, lt);
    if (gt === -1) {
      pushText(html.slice(lt));
      break;
    }
    const inside = html.slice(lt + 1, gt);
    i = gt + 1;
    if (inside[0] === "!" || inside[0] === "?") continue; // doctype
    if (inside[0] === "/") {
      const tag = inside.slice(1).trim().toLowerCase();
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at; // closes it and anything left open inside it
      continue;
    }
    const m = /^([a-zA-Z][a-zA-Z0-9-]*)([\s\S]*)$/.exec(inside);
    if (!m) {
      pushText(`<${inside}>`);
      continue;
    }
    const tag = m[1].toLowerCase();
    const attrs: Record<string, string> = {};
    for (const a of m[2].replace(/\/\s*$/, "").matchAll(ATTR)) {
      attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? "");
    }
    const el: ElementNode = { type: "element", tag, attrs, children: [] };
    top().children.push(el);
    if (!VOID.has(tag) && !/\/\s*$/.test(inside)) stack.push(el);
  }
  return root.children;
}

/** The ">" that ends a tag, ignoring any ">" inside quoted attribute values. */
function findTagEnd(html: string, from: number): number {
  let quote = "";
  for (let i = from + 1; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

export const isElement = (n: HtmlNode): n is ElementNode => n.type === "element";

/** All the text inside a node. <br> counts as a line break. */
export function textOf(node: HtmlNode): string {
  if (node.type === "text") return node.text;
  if (node.tag === "br") return "\n";
  return node.children.map(textOf).join("");
}
