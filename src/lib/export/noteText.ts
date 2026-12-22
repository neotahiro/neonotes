import { readSettings } from "../editor/noteSettings";
import { scriptText } from "./scripts";
import { isElement, parseHtml, textOf, type ElementNode, type HtmlNode } from "./htmlTree";

/** "md" keeps the formatting as Markdown. "text" gives the words only, laid out plainly. */
export type TextStyle = "md" | "text";

const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "hr", "table", "figure", "div", "section"]);
const NBSP = / /g;

interface Ctx {
  style: TextStyle;
  notes: string[];
}

const escapeMd = (s: string) => s.replace(/([\\`*_[\]<])/g, "\\$1");

/** Wraps text in a marker, keeping any spaces at the ends outside it (Markdown needs that). */
function wrap(marker: string, s: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  if (!m || !m[2]) return s;
  return `${m[1]}${marker}${m[2]}${marker}${m[3]}`;
}

function inline(nodes: HtmlNode[], c: Ctx): string {
  return nodes.map((n) => inlineOne(n, c)).join("");
}

function inlineOne(n: HtmlNode, c: Ctx): string {
  if (n.type === "text") {
    const t = n.text.replace(NBSP, " ").replace(/\s*\n\s*/g, " ");
    return c.style === "md" ? escapeMd(t) : t;
  }
  const md = c.style === "md";
  switch (n.tag) {
    case "br":
      return md ? "  \n" : "\n";
    case "strong":
    case "b":
      return md ? wrap("**", inline(n.children, c)) : inline(n.children, c);
    case "em":
    case "i":
      return md ? wrap("*", inline(n.children, c)) : inline(n.children, c);
    case "s":
    case "del":
    case "strike":
      return md ? wrap("~~", inline(n.children, c)) : inline(n.children, c);
    case "u": {
      const inner = inline(n.children, c);
      return md && inner.trim() ? `<u>${inner}</u>` : inner;
    }
    case "code": {
      const raw = textOf(n);
      if (!md) return raw;
      const fence = raw.includes("`") ? "``" : "`";
      return raw ? `${fence}${raw}${fence}` : "";
    }
    case "a": {
      const label = inline(n.children, c);
      const href = n.attrs.href ?? "";
      if (!href) return label;
      if (md) return `[${label}](${href.replace(/\)/g, "%29").replace(/ /g, "%20")})`;
      return label.trim() === href ? href : `${label} (${href})`;
    }
    case "sup":
      if (n.attrs["data-footnote-id"] !== undefined) {
        c.notes.push(n.attrs["data-footnote"] ?? "");
        return md ? `[^${c.notes.length}]` : `[${c.notes.length}]`;
      }
      return scriptText(inline(n.children, c), "sup", md);
    case "sub":
      return scriptText(inline(n.children, c), "sub", md);
    case "span":
      if (n.attrs["data-note-link"] !== undefined) {
        const label = textOf(n);
        return md ? `[[${escapeMd(label)}]]` : label;
      }
      return inline(n.children, c);
    case "img":
      return picture(n.attrs.alt, c);
    case "input":
    case "label":
      return "";
    default:
      return inline(n.children, c);
  }
}

function picture(alt: string | undefined, c: Ctx, caption = ""): string {
  const words = [alt, caption].filter((s) => s && s.trim()).join(" — ");
  const label = words ? `Picture: ${words}` : "Picture";
  return c.style === "md" ? `*[${label}]*` : `[${label}]`;
}

const indent = (lines: string[], first: string, rest: string) => lines.map((l, i) => (l === "" ? "" : (i === 0 ? first : rest) + l));

/** Block-level content to lines. Loose text sitting between blocks becomes a paragraph. */
function blocks(nodes: HtmlNode[], c: Ctx, inItem = false): string[] {
  const out: string[] = [];
  let run: HtmlNode[] = [];
  const flush = () => {
    if (!run.length) return;
    const text = inline(run, c).trim();
    run = [];
    if (text) out.push(text, "");
  };
  for (const n of nodes) {
    if (isElement(n) && BLOCK.has(n.tag)) {
      flush();
      if (inItem && (n.tag === "ul" || n.tag === "ol") && out[out.length - 1] === "") out.pop(); // a nested list sits right under its item
      const lines = block(n, c);
      if (lines.length) out.push(...lines, "");
    } else run.push(n);
  }
  flush();
  while (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

function block(n: ElementNode, c: Ctx): string[] {
  const md = c.style === "md";
  switch (n.tag) {
    case "p": {
      const text = inline(n.children, c).replace(/^\s+|\s+$/g, "");
      return [text];
    }
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
      const text = inline(n.children, c).trim();
      return [md ? `${"#".repeat(Number(n.tag[1]))} ${text}` : text];
    }
    case "blockquote":
      return indent(blocks(n.children, c), "> ", "> ").map((l) => (l === "" ? ">" : l));
    case "pre": {
      const raw = textOf(n).replace(/\n$/, "");
      if (!md) return raw.split("\n");
      const lang = /language-([\w+-]+)/.exec(textOfClass(n))?.[1] ?? "";
      const fence = raw.includes("```") ? "~~~" : "```";
      return [fence + lang, ...raw.split("\n"), fence];
    }
    case "hr":
      return [md ? "---" : "* * *"];
    case "ul":
    case "ol":
      return list(n, c);
    case "table":
      return table(n, c);
    case "figure": {
      const img = n.children.find((x): x is ElementNode => isElement(x) && x.tag === "img");
      const cap = n.children.find((x): x is ElementNode => isElement(x) && x.tag === "figcaption");
      return [picture(img?.attrs.alt, c, cap ? textOf(cap).trim() : "")];
    }
    default:
      return blocks(n.children, c);
  }
}

const textOfClass = (n: ElementNode): string => {
  const code = n.children.find((x): x is ElementNode => isElement(x) && x.tag === "code");
  return code?.attrs.class ?? n.attrs.class ?? "";
};

function list(n: ElementNode, c: Ctx): string[] {
  const md = c.style === "md";
  const ordered = n.tag === "ol";
  const start = Number(n.attrs.start) || 1;
  const task = n.attrs["data-type"] === "taskList";
  const out: string[] = [];
  let k = 0;
  for (const li of n.children.filter((x): x is ElementNode => isElement(x) && x.tag === "li")) {
    const checked = li.attrs["data-checked"] === "true";
    const marker = task
      ? md ? `- [${checked ? "x" : " "}] ` : `[${checked ? "x" : " "}] `
      : ordered ? `${start + k}. ` : md ? "- " : "• ";
    k++;
    const lines = blocks(li.children, c, true);
    const body = lines.length ? lines : [""];
    out.push(...indent(body, marker, " ".repeat(marker.length)).map((l) => l.replace(/\s+$/, "")));
  }
  return out;
}

function table(n: ElementNode, c: Ctx): string[] {
  const md = c.style === "md";
  const rows: string[][] = [];
  const collect = (nodes: HtmlNode[]) => {
    for (const x of nodes) {
      if (!isElement(x)) continue;
      if (x.tag === "tr") {
        rows.push(
          x.children
            .filter((cell): cell is ElementNode => isElement(cell) && (cell.tag === "td" || cell.tag === "th"))
            .map((cell) => {
              const t = blocks(cell.children, c).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
              return md ? t.replace(/\|/g, "\\|") : t;
            }),
        );
      } else collect(x.children);
    }
  };
  collect(n.children);
  if (!rows.length) return [];
  const width = Math.max(...rows.map((r) => r.length));
  const full = rows.map((r) => [...r, ...Array(width - r.length).fill("")]);
  if (!md) return full.map((r) => r.join("\t"));
  const line = (r: string[]) => `| ${r.join(" | ")} |`;
  return [line(full[0]), line(Array(width).fill("---")), ...full.slice(1).map(line)];
}

/** One note as Markdown or plain text, with its title first. Hidden settings and comments are left out. */
export function noteToText(note: { name: string; content: string }, style: TextStyle): string {
  const { settings, markerLength } = readSettings(note.content);
  const body = markerLength ? note.content.slice(markerLength) : note.content;
  const c: Ctx = { style, notes: [] };
  const lines = blocks(parseHtml(body), c);
  const title = (note.name || "Untitled").trim();
  const head = [style === "md" ? `# ${escapeMd(title)}` : title, ""];
  if (settings.tags.length) head.push(style === "md" ? `Tags: ${settings.tags.map((t) => `#${t.replace(/ /g, "-")}`).join(" ")}` : `Tags: ${settings.tags.join(", ")}`, "");
  const tail: string[] = [];
  if (c.notes.length) {
    tail.push("", style === "md" ? "" : "Notes");
    c.notes.forEach((t, i) => tail.push(style === "md" ? `[^${i + 1}]: ${t}` : `${i + 1}. ${t}`));
  }
  return [...head, ...lines, ...tail].join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "") + "\n";
}
