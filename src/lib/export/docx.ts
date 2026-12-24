import { createZip } from "../backup/zip";
import { cleanIndent } from "../editor/indent";
import { columnShares } from "../editor/tableWidths";
import { readSettings } from "../editor/noteSettings";
import { isElement, parseHtml, textOf, type ElementNode, type HtmlNode } from "./htmlTree";

/**
 * A note as a Word (.docx) file. A .docx is a zip of small XML files, so it is written here by hand, with no extra
 * package. Nothing in this file needs a browser, so it can be tested on its own.
 */

/** A picture ready for Word (Word reads PNG and JPEG; the browser side converts the rest). */
export interface DocxImage {
  bytes: Uint8Array;
  ext: "png" | "jpeg";
  /** Size in pixels. */
  width: number;
  height: number;
}

// A4 with 1 inch margins. All sizes below are in twips (1/20 of a point) unless said otherwise.
const PAGE_W = 11906;
const PAGE_H = 16838;
const MARGIN = 1440;
const TEXT_W = PAGE_W - MARGIN * 2;
const EMU_PER_TWIP = 635;
const INDENT_TWIPS = 720; // one indent step: half an inch
const BODY_PT = 11;
const BODY_FONT = "Cambria";

const FONT_NAMES: Record<string, string> = {
  "font-serif": "Literata", "font-lora": "Lora", "font-merriweather": "Merriweather", "font-garamond": "EB Garamond",
  "font-playfair": "Playfair Display", "font-tinos": "Times New Roman", "font-caladea": "Cambria", "font-source-serif": "Source Serif 4",
  "font-crimson": "Crimson Pro", "font-baskerville": "Libre Baskerville", "font-pt-serif": "PT Serif", "font-sans": "Figtree",
  "font-inter": "Inter", "font-nunito": "Nunito", "font-arimo": "Arial", "font-open-sans": "Open Sans", "font-source-sans": "Source Sans 3",
  "font-lato": "Lato", "font-work-sans": "Work Sans", "font-caveat": "Caveat", "font-dancing": "Dancing Script",
};

const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
export const esc = (s: string) =>
  s.replace(BAD_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Fmt {
  b?: boolean; i?: boolean; u?: boolean; strike?: boolean; code?: boolean; sup?: boolean; sub?: boolean;
  color?: string; fill?: string; font?: string; sizeHalfPt?: number;
}

interface Ctx {
  images: Map<string, DocxImage>;
  footnotes: string[];
  links: Map<string, string>; // relationship id -> address
  media: { name: string; data: Uint8Array }[];
  numbering: string[]; // extra <w:num> entries
  nextNum: number;
  nextDrawing: number;
  missingImages: number;
}

// ---------- style helpers ----------

function styleProp(style: string | undefined, name: string): string | null {
  if (!style) return null;
  for (const part of style.split(";")) {
    const i = part.indexOf(":");
    if (i > 0 && part.slice(0, i).trim().toLowerCase() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export function colorHex(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(v) ?? /^#([0-9a-f]{3})$/i.exec(v);
  if (hex) return (hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1]).toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("").toUpperCase();
  return undefined;
}

export function fontName(css: string | null | undefined): string | undefined {
  if (!css) return undefined;
  const v = /var\(--(font-[a-z0-9-]+)\)/.exec(css);
  if (v) return FONT_NAMES[v[1]];
  const first = css.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return first && !first.startsWith("var(") ? first : undefined;
}

/** "1.25em" to Word half-points (the body text is 11 pt). */
export function emToHalfPoints(em: string | null | undefined): number | undefined {
  const m = /^(\d*\.?\d+)em$/.exec((em ?? "").trim());
  if (!m) return undefined;
  const hp = Math.round(parseFloat(m[1]) * BODY_PT * 2);
  return hp >= 8 && hp <= 400 ? hp : undefined;
}

function rPr(f: Fmt, extra = ""): string {
  let x = extra;
  if (f.font || f.code) {
    const n = esc(f.code ? "Consolas" : (f.font as string));
    x += `<w:rFonts w:ascii="${n}" w:hAnsi="${n}" w:cs="${n}" w:eastAsia="${n}"/>`;
  }
  if (f.b) x += "<w:b/><w:bCs/>";
  if (f.i) x += "<w:i/><w:iCs/>";
  if (f.strike) x += "<w:strike/>";
  if (f.color) x += `<w:color w:val="${f.color}"/>`;
  if (f.sizeHalfPt) x += `<w:sz w:val="${f.sizeHalfPt}"/><w:szCs w:val="${f.sizeHalfPt}"/>`;
  if (f.fill) x += `<w:shd w:val="clear" w:color="auto" w:fill="${f.fill}"/>`;
  if (f.u) x += '<w:u w:val="single"/>';
  if (f.sup) x += '<w:vertAlign w:val="superscript"/>';
  if (f.sub) x += '<w:vertAlign w:val="subscript"/>';
  return x ? `<w:rPr>${x}</w:rPr>` : "";
}

// ---------- inline content ----------

function textRuns(text: string, f: Fmt): string {
  const clean = text.replace(/ /g, " ");
  const parts = clean.split("\n");
  return parts
    .map((part, i) => {
      const br = i > 0 ? `<w:r>${rPr(f)}<w:br/></w:r>` : "";
      return br + (part ? `<w:r>${rPr(f)}<w:t xml:space="preserve">${esc(part)}</w:t></w:r>` : "");
    })
    .join("");
}

function inline(nodes: HtmlNode[], f: Fmt, c: Ctx): string {
  return nodes.map((n) => inlineOne(n, f, c)).join("");
}

function inlineOne(n: HtmlNode, f: Fmt, c: Ctx): string {
  if (n.type === "text") return n.text ? textRuns(n.text.replace(/[\r\n]+\s*/g, " "), f) : "";
  switch (n.tag) {
    case "br":
      return `<w:r>${rPr(f)}<w:br/></w:r>`;
    case "strong": case "b":
      return inline(n.children, { ...f, b: true }, c);
    case "em": case "i":
      return inline(n.children, { ...f, i: true }, c);
    case "u":
      return inline(n.children, { ...f, u: true }, c);
    case "s": case "del": case "strike":
      return inline(n.children, { ...f, strike: true }, c);
    case "code":
      return inline(n.children, { ...f, code: true, fill: f.fill ?? "EEEEEE" }, c);
    case "sub":
      return inline(n.children, { ...f, sub: true }, c);
    case "sup": {
      if (n.attrs["data-footnote-id"] !== undefined) {
        c.footnotes.push(n.attrs["data-footnote"] ?? "");
        return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${c.footnotes.length}"/></w:r>`;
      }
      return inline(n.children, { ...f, sup: true }, c);
    }
    case "mark": {
      const fill = colorHex(n.attrs["data-color"]) ?? colorHex(styleProp(n.attrs.style, "background-color")) ?? "FFF2A8";
      return inline(n.children, { ...f, fill }, c);
    }
    case "a": {
      const href = (n.attrs.href ?? "").trim();
      const body = inline(n.children, f, c);
      if (!/^(https?:|mailto:|tel:)/i.test(href)) return body;
      const id = `rIdLink${c.links.size + 1}`;
      c.links.set(id, href);
      // Link text gets the Hyperlink character style (blue, underlined) unless the writer coloured it.
      const styled = inline(n.children, { ...f, u: true, color: f.color ?? "0563C1" }, c);
      return `<w:hyperlink r:id="${id}" w:history="1">${styled || body}</w:hyperlink>`;
    }
    case "span": {
      const next: Fmt = { ...f };
      const font = fontName(styleProp(n.attrs.style, "font-family"));
      const size = emToHalfPoints(styleProp(n.attrs.style, "font-size"));
      const color = colorHex(styleProp(n.attrs.style, "color"));
      if (font) next.font = font;
      if (size) next.sizeHalfPt = size;
      if (color) next.color = color;
      return inline(n.children, next, c);
    }
    case "input": case "label": case "img":
      return "";
    default:
      return inline(n.children, f, c);
  }
}

// ---------- paragraphs ----------

interface ParaOpts {
  style?: string;
  jc?: string;
  left?: number;
  hanging?: number;
  firstLine?: number;
  num?: { id: number; level: number };
  keepNext?: boolean;
  shade?: string;
  border?: "bottom" | "left";
}

function para(runs: string, o: ParaOpts = {}): string {
  let p = "";
  if (o.style) p += `<w:pStyle w:val="${o.style}"/>`;
  if (o.keepNext) p += "<w:keepNext/>";
  if (o.num) p += `<w:numPr><w:ilvl w:val="${o.num.level}"/><w:numId w:val="${o.num.id}"/></w:numPr>`;
  if (o.border === "bottom") p += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>';
  if (o.border === "left") p += '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="AAAAAA"/></w:pBdr>';
  if (o.shade) p += `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>`;
  if (o.left || o.hanging || o.firstLine) {
    p += `<w:ind w:left="${o.left ?? 0}"${o.hanging ? ` w:hanging="${o.hanging}"` : ""}${o.firstLine ? ` w:firstLine="${o.firstLine}"` : ""}/>`;
  }
  if (o.jc) p += `<w:jc w:val="${o.jc}"/>`;
  return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ""}${runs}</w:p>`;
}

function alignOf(n: ElementNode): string | undefined {
  const a = styleProp(n.attrs.style, "text-align");
  return a === "center" ? "center" : a === "right" ? "right" : a === "justify" ? "both" : undefined;
}

function paragraphOpts(n: ElementNode, base: ParaOpts = {}): ParaOpts {
  const o: ParaOpts = { ...base, jc: alignOf(n) ?? base.jc };
  if (n.attrs["data-caption"] === "true") o.style = "Caption";
  const level = cleanIndent(n.attrs["data-indent"]);
  const left = (base.left ?? 0) + level * INDENT_TWIPS;
  const kind = n.attrs["data-indent-style"];
  if (kind === "hanging") { o.left = left + INDENT_TWIPS; o.hanging = INDENT_TWIPS; }
  else if (kind === "first") { o.left = left; o.firstLine = INDENT_TWIPS; }
  else if (left) o.left = left;
  return o;
}

// ---------- pictures ----------

const SIZE_SHARE: Record<string, number> = { s: 0.5, m: 0.8, l: 1, full: 1 };

function picture(fig: ElementNode, c: Ctx): string {
  const id = fig.attrs["data-note-image"] ?? "";
  const img = fig.children.find((x): x is ElementNode => isElement(x) && x.tag === "img");
  const alt = img?.attrs.alt ?? "";
  const capEl = fig.children.find((x): x is ElementNode => isElement(x) && x.tag === "figcaption");
  const caption = capEl ? textOf(capEl).trim() : "";
  const jc = fig.attrs["data-align"] === "left" ? "left" : fig.attrs["data-align"] === "right" ? "right" : "center";
  const data = c.images.get(id);
  let out: string;
  if (!data) {
    c.missingImages++;
    out = para(textRuns(`[Picture${alt ? `: ${alt}` : ""}]`, { i: true, color: "777777" }), { jc });
  } else {
    const index = c.media.length + 1;
    const name = `image${index}.${data.ext === "jpeg" ? "jpg" : "png"}`;
    c.media.push({ name, data: data.bytes });
    const maxW = Math.round(TEXT_W * (SIZE_SHARE[fig.attrs["data-size"] ?? "m"] ?? 0.8) * EMU_PER_TWIP);
    const maxH = Math.round((PAGE_H - MARGIN * 2 - 600) * EMU_PER_TWIP);
    const ratio = data.height / Math.max(1, data.width);
    let w = Math.min(maxW, Math.round(data.width * 9525));
    let h = Math.round(w * ratio);
    if (h > maxH) { h = maxH; w = Math.round(h / ratio); }
    const n = c.nextDrawing++;
    const rid = `rIdImg${index}`;
    out = para(
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/>` +
        `<wp:docPr id="${n}" name="Picture ${n}" descr="${esc(alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
        `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>` +
        `<pic:nvPicPr><pic:cNvPr id="${n}" name="${name}" descr="${esc(alt)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
        `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
        `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
      { jc, keepNext: !!caption },
    );
  }
  return caption ? out + para(textRuns(caption, {}), { style: "Caption", jc }) : out;
}

// ---------- blocks ----------

const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "hr", "table", "figure", "div", "section"]);

function blocks(nodes: HtmlNode[], c: Ctx, base: ParaOpts = {}): string {
  let out = "";
  let run: HtmlNode[] = [];
  const flush = () => {
    if (!run.length) return;
    const runs = inline(run, {}, c);
    run = [];
    if (runs.trim()) out += para(runs, base);
  };
  for (const n of nodes) {
    if (isElement(n) && BLOCK.has(n.tag)) {
      flush();
      out += block(n, c, base);
    } else run.push(n);
  }
  flush();
  return out;
}

function block(n: ElementNode, c: Ctx, base: ParaOpts): string {
  switch (n.tag) {
    case "p":
      return para(inline(n.children, {}, c), paragraphOpts(n, base));
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
      const level = Math.min(4, Number(n.tag[1]));
      return para(inline(n.children, {}, c), { ...paragraphOpts(n, base), style: `Heading${level}`, keepNext: true });
    }
    case "blockquote":
      return blocks(n.children, c, { ...base, style: "Quote" });
    case "pre": {
      const lines = textOf(n).replace(/\n$/, "").split("\n");
      return lines.map((l) => para(l ? textRuns(l, { code: true }) : "", { ...base, style: "CodeBlock" })).join("");
    }
    case "hr":
      return para("", { border: "bottom" });
    case "ul": case "ol":
      return list(n, c, 0);
    case "table":
      return table(n, c);
    case "figure":
      return n.attrs["data-note-image"] !== undefined ? picture(n, c) : blocks(n.children, c, base);
    default:
      return blocks(n.children, c, base);
  }
}

// ---------- lists ----------

function list(n: ElementNode, c: Ctx, level: number): string {
  const lvl = Math.min(level, 8);
  const task = n.attrs["data-type"] === "taskList";
  let numId: number;
  if (n.tag === "ol") {
    numId = c.nextNum++;
    const start = Number(n.attrs.start) || 1;
    c.numbering.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="${lvl}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`);
  } else numId = 1;
  let out = "";
  for (const li of n.children.filter((x): x is ElementNode => isElement(x) && x.tag === "li")) {
    const checked = li.attrs["data-checked"] === "true";
    const id = task ? (checked ? 4 : 3) : numId;
    let first = true;
    const item = (runs: string, extra: ParaOpts = {}) => {
      const p = first ? para(runs, { style: "ListParagraph", num: { id, level: lvl }, ...extra }) : para(runs, { style: "ListParagraph", left: 540 * (lvl + 1) + 360, ...extra });
      first = false;
      return p;
    };
    let loose: HtmlNode[] = [];
    const flush = () => {
      if (!loose.length) return;
      const runs = inline(loose, {}, c);
      loose = [];
      if (runs.trim()) out += item(runs);
    };
    for (const child of li.children) {
      if (isElement(child) && (child.tag === "ul" || child.tag === "ol")) {
        flush();
        if (first) out += item(""); // a list that starts with a nested list still needs its own marker line
        out += list(child, c, level + 1);
      } else if (isElement(child) && child.tag === "p") {
        flush();
        out += item(inline(child.children, {}, c), { jc: alignOf(child) });
      } else if (isElement(child) && BLOCK.has(child.tag)) {
        flush();
        out += item(inline(child.children, {}, c));
      } else loose.push(child);
    }
    flush();
    if (first) out += item(""); // an empty item
  }
  return out;
}

// ---------- tables ----------

function table(n: ElementNode, c: Ctx): string {
  const rows: ElementNode[] = [];
  const collect = (nodes: HtmlNode[]) => {
    for (const x of nodes) {
      if (!isElement(x)) continue;
      if (x.tag === "tr") rows.push(x);
      else collect(x.children);
    }
  };
  collect(n.children);
  if (!rows.length) return "";
  const cellsOf = (r: ElementNode) => r.children.filter((x): x is ElementNode => isElement(x) && (x.tag === "td" || x.tag === "th"));
  const width = Math.max(1, ...rows.map((r) => cellsOf(r).reduce((s, cell) => s + Math.max(1, Number(cell.attrs.colspan) || 1), 0)));
  const shares = columnShares(rows.map((r) => cellsOf(r).map((cell) => ({
    colspan: Number(cell.attrs.colspan) || 1,
    rowspan: Number(cell.attrs.rowspan) || 1,
    widths: (cell.attrs.colwidth ?? "").split(",").map(Number),
  }))));
  const colW = Array.from({ length: width }, (_, i) => Math.floor(TEXT_W * (shares?.[i] !== undefined ? shares[i] / 100 : 1 / width)));
  const spanW = (from: number, span: number) => colW.slice(from, from + span).reduce((a, b) => a + b, 0);
  const carried: number[] = Array(width).fill(0); // rows still to continue a merged cell, per column
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/>`;
  let xml =
    `<w:tbl><w:tblPr><w:tblW w:w="${spanW(0, width)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${colW.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
  for (const r of rows) {
    xml += "<w:tr>";
    const cells = cellsOf(r);
    let col = 0;
    let k = 0;
    while (col < width) {
      if (carried[col] > 0) {
        carried[col]--;
        xml += `<w:tc><w:tcPr><w:tcW w:w="${colW[col]}" w:type="dxa"/><w:vMerge/></w:tcPr><w:p/></w:tc>`;
        col++;
        continue;
      }
      const cell = cells[k++];
      if (!cell) break;
      const span = Math.min(width - col, Math.max(1, Number(cell.attrs.colspan) || 1));
      const rowspan = Math.max(1, Number(cell.attrs.rowspan) || 1);
      if (rowspan > 1) for (let j = col; j < col + span; j++) carried[j] = rowspan - 1;
      const head = cell.tag === "th";
      let props = `<w:tcW w:w="${spanW(col, span)}" w:type="dxa"/>`;
      if (span > 1) props += `<w:gridSpan w:val="${span}"/>`;
      if (rowspan > 1) props += '<w:vMerge w:val="restart"/>';
      if (head) props += '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>';
      let body = blocks(cell.children, c, { style: "TableText" });
      if (head) body = body.replace(/<w:r>(?!<w:rPr>)/g, "<w:r><w:rPr><w:b/><w:bCs/></w:rPr>").replace(/<w:r><w:rPr>(?!<w:b\/>)/g, "<w:r><w:rPr><w:b/><w:bCs/>");
      xml += `<w:tc><w:tcPr>${props}</w:tcPr>${body || "<w:p/>"}${body.endsWith("</w:p>") ? "" : "<w:p/>"}</w:tc>`;
      col += span;
    }
    xml += "</w:tr>";
  }
  // A table must be followed by a paragraph, and a small gap looks better than none.
  return xml + "</w:tbl>" + para("");
}

// ---------- fixed parts ----------

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function stylesXml(lineHeight: number, gapEm: number): string {
  const line = Math.round((lineHeight / 1.2) * 240);
  const after = Math.round(gapEm * BODY_PT * 20);
  const heading = (n: number, pt: number, before: number) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/></w:rPr></w:style>`;
  return (
    XML_HEAD +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${BODY_FONT}" w:hAnsi="${BODY_FONT}" w:cs="${BODY_FONT}" w:eastAsia="${BODY_FONT}"/><w:sz w:val="${BODY_PT * 2}"/><w:szCs w:val="${BODY_PT * 2}"/><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ne-NP"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="${after}" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr></w:style>` +
    heading(1, 20, 360) + heading(2, 16, 300) + heading(3, 13, 240) + heading(4, 11, 200) +
    `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="AAAAAA"/></w:pBdr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:iCs/><w:color w:val="555555"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:color w:val="555555"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:contextualSpacing/></w:pPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>` +
    `</w:styles>`
  );
}

function numberingXml(extra: string[]): string {
  const levels = (kind: "bullet" | "decimal" | "open" | "checked") =>
    Array.from({ length: 9 }, (_, i) => {
      const left = 540 + 540 * i;
      const fmt = kind === "decimal" ? "decimal" : "bullet";
      const text =
        kind === "decimal" ? `%${i + 1}.` : kind === "open" ? "☐" : kind === "checked" ? "☒" : ["•", "◦", "▪"][i % 3];
      const font = kind === "decimal" ? "" : `<w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/></w:rPr>`;
      return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr>${font}</w:lvl>`;
    }).join("");
  const abstract = (id: number, kind: "bullet" | "decimal" | "open" | "checked") =>
    `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${levels(kind)}</w:abstractNum>`;
  return (
    XML_HEAD +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    abstract(1, "bullet") + abstract(2, "decimal") + abstract(3, "open") + abstract(4, "checked") +
    `<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="3"/></w:num><w:num w:numId="4"><w:abstractNumId w:val="4"/></w:num>` +
    extra.join("") +
    `</w:numbering>`
  );
}

function footnotesXml(notes: string[]): string {
  const body = notes
    .map(
      (t, i) =>
        `<w:footnote w:id="${i + 1}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>${textRuns(" " + t, {})}</w:p></w:footnote>`,
    )
    .join("");
  return (
    XML_HEAD +
    `<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>` +
    `<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>` +
    body +
    `</w:footnotes>`
  );
}

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export interface DocxResult {
  blob: Blob;
  /** Pictures in the note that could not be included. */
  missingImages: number;
}

/** The ids of the pictures in a saved note (so the caller can fetch them first). */
export function pictureIds(content: string): string[] {
  const ids = new Set<string>();
  for (const m of content.matchAll(/data-note-image="([a-f0-9]{32})"/g)) ids.add(m[1]);
  return [...ids];
}

/** One note as a .docx file. */
export function noteToDocx(note: { name: string; content: string }, images: Map<string, DocxImage>, now: Date = new Date()): DocxResult {
  const { settings, markerLength } = readSettings(note.content);
  const body = markerLength ? note.content.slice(markerLength) : note.content;
  const c: Ctx = { images, footnotes: [], links: new Map(), media: [], numbering: [], nextNum: 10, nextDrawing: 1, missingImages: 0 };
  const title = (note.name || "Untitled").trim();
  let xml = para(textRuns(title, {}), { style: "Title" });
  if (settings.tags.length) xml += para(textRuns(`Tags: ${settings.tags.join(", ")}`, { color: "777777" }));
  xml += blocks(parseHtml(body), c);
  const doc =
    XML_HEAD +
    `<w:document ${NS}><w:body>${xml}<w:sectPr><w:pgSz w:w="${PAGE_W}" w:h="${PAGE_H}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const hasNotes = c.footnotes.length > 0;
  const rels = [
    `<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>`,
    `<Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/>`,
    `<Relationship Id="rId3" Type="${REL}/settings" Target="settings.xml"/>`,
    ...(hasNotes ? [`<Relationship Id="rId4" Type="${REL}/footnotes" Target="footnotes.xml"/>`] : []),
    ...[...c.links].map(([id, href]) => `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${esc(href)}" TargetMode="External"/>`),
    ...c.media.map((m, i) => `<Relationship Id="rIdImg${i + 1}" Type="${REL}/image" Target="media/${m.name}"/>`),
  ];
  const settingsXml =
    XML_HEAD +
    `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${hasNotes ? '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr>' : ""}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const types =
    XML_HEAD +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
    `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>` +
    (hasNotes ? `<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>` : "") +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const iso = now.toISOString().replace(/\.\d+Z$/, "Z");
  const core =
    XML_HEAD +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>NeoNotes</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;

  const zipped = createZip(
    [
      { path: "[Content_Types].xml", data: types },
      { path: "_rels/.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
      { path: "docProps/core.xml", data: core },
      { path: "word/document.xml", data: doc },
      { path: "word/_rels/document.xml.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>` },
      { path: "word/styles.xml", data: stylesXml(settings.spacing.lineHeight, settings.spacing.paragraph) },
      { path: "word/numbering.xml", data: numberingXml(c.numbering) },
      { path: "word/settings.xml", data: settingsXml },
      ...(hasNotes ? [{ path: "word/footnotes.xml", data: footnotesXml(c.footnotes) }] : []),
      ...c.media.map((m) => ({ path: `word/media/${m.name}`, data: m.data })),
    ],
    now,
  );
  const blob = new Blob([zipped], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  return { blob, missingImages: c.missingImages };
}
