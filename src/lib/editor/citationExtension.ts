import { Node, mergeAttributes } from "@tiptap/core";
import { buildReferences, type Entry, type Run } from "@/lib/citations/apa";
import { labelText } from "@/lib/citations/inText";
import { sanitizeSource, type Source } from "@/lib/citations/source";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_IDS = 20;
const MAX_SOURCES = 500;

/** The shown text of a citation, as saved in the note: runs of text, some in italics. */
function readRuns(raw: string | null, fallback: string): Run[] {
  try {
    const v: unknown = JSON.parse(raw ?? "");
    if (Array.isArray(v)) {
      const out: Run[] = [];
      for (const r of v.slice(0, 80)) {
        if (r && typeof r === "object" && typeof (r as Run).text === "string") {
          const text = (r as Run).text.slice(0, 300);
          out.push((r as Run).italic === true ? { text, italic: true } : { text });
        }
      }
      if (out.length) return out;
    }
  } catch { /* fall back to the plain text */ }
  return [{ text: fallback.slice(0, 300) || "(?)" }];
}

function readSources(raw: string | null): Source[] {
  try {
    const v: unknown = JSON.parse(raw ?? "");
    if (!Array.isArray(v)) return [];
    const out: Source[] = [];
    for (const x of v.slice(0, MAX_SOURCES)) {
      const id = x && typeof x === "object" ? (x as { id?: unknown }).id : null;
      const s = sanitizeSource(id, x, 0);
      if (s) out.push(s);
    }
    return out;
  } catch {
    return [];
  }
}

const idsOf = (el: HTMLElement): string[] => (el.getAttribute("data-citation") ?? "").split(",").filter((x) => ID_PATTERN.test(x)).slice(0, MAX_IDS);

/**
 * An in-text citation such as (Smith & Lee, 2021). It remembers which sources it cites (by id) and shows their text;
 * the text is kept up to date from the library, and is saved in the note too so exports and other devices show it.
 */
export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      ids: {
        default: [] as string[],
        parseHTML: (el) => idsOf(el),
        renderHTML: (attrs) => ({ "data-citation": (attrs.ids as string[]).join(",") }),
      },
      mode: {
        default: "paren",
        parseHTML: (el) => { const m = el.getAttribute("data-mode"); return m === "narr" || m === "year" ? m : "paren"; },
        renderHTML: (attrs) => (attrs.mode === "narr" || attrs.mode === "year" ? { "data-mode": attrs.mode } : {}),
      },
      possessive: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-possessive") === "true",
        renderHTML: (attrs) => (attrs.possessive ? { "data-possessive": "true" } : {}),
      },
      locator: {
        default: "",
        parseHTML: (el) => (el.getAttribute("data-locator") ?? "").slice(0, 40),
        renderHTML: (attrs) => (attrs.locator ? { "data-locator": attrs.locator } : {}),
      },
      prefix: {
        default: "",
        parseHTML: (el) => (el.getAttribute("data-prefix") ?? "").slice(0, 30),
        renderHTML: (attrs) => (attrs.prefix ? { "data-prefix": attrs.prefix } : {}),
      },
      label: {
        default: [{ text: "(?)" }] as Run[],
        parseHTML: (el) => readRuns(el.getAttribute("data-label"), el.textContent ?? ""),
        renderHTML: (attrs) => ({ "data-label": JSON.stringify(attrs.label) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-citation]", getAttrs: (el) => (idsOf(el as HTMLElement).length ? null : false) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const runs = node.attrs.label as Run[];
    const children = runs.map((r) => (r.italic ? ["em", r.text] : r.text));
    return ["span", mergeAttributes({ class: "citation" }, HTMLAttributes), ...children];
  },

  renderText({ node }) {
    return labelText(node.attrs.label as Run[]);
  },
});

const entryDom = (entry: Entry) => entry.map((r) => (r.link ? ["a", { href: r.link }, r.text] : r.italic ? ["em", r.text] : r.text));

/**
 * The reference list: a centred "References" and every source the note cites, A to Z, with hanging indents.
 * It keeps its own copy of the sources, so it stays right on a device that has not loaded the library.
 */
export const ReferenceList = Node.create({
  name: "referenceList",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      sources: {
        default: [] as Source[],
        parseHTML: (el) => readSources(el.getAttribute("data-sources")),
        renderHTML: (attrs) => ({ "data-sources": JSON.stringify(attrs.sources) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-reference-list]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const list = buildReferences(node.attrs.sources as Source[]);
    const rows = list.length
      ? list.map((e) => ["p", { "data-indent-style": "hanging" }, ...entryDom(e.entry)])
      : [["p", {}, ["em", "No sources are cited in this note yet."]]];
    return [
      "div",
      mergeAttributes({ class: "reference-list", "data-reference-list": "" }, HTMLAttributes),
      ["p", { style: "text-align: center" }, ["strong", "References"]],
      ...rows,
    ];
  },

  renderText() {
    return "";
  },
});
