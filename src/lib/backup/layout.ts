import { indentCss } from "../editor/indent";
import { readSettings } from "../editor/noteSettings";

/** The part of a note or folder that a backup needs. */
export interface BackupNode {
  id: string;
  kind: string;
  name: string;
  parentId: string | null;
  favorite?: boolean;
  pinned?: boolean;
  order?: number;
  content: string;
  /** Where a note remembers the id it was first created with (links between notes use it). */
  sync?: { localId?: string };
  createdAt: number;
  updatedAt: number;
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_NAME = 80;

/** A name that is safe as a file or folder name on Windows, Mac, Linux and Android. */
export function safeName(name: string, fallback = "Untitled"): string {
  let clean = name
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  clean = Array.from(clean).slice(0, MAX_NAME).join("").replace(/[. ]+$/, "").trim();
  if (!clean) return fallback;
  return RESERVED.test(clean) ? `${clean}_` : clean;
}

function unique(base: string, ext: string, used: Set<string>): string {
  let name = `${base}${ext}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
  used.add(name.toLowerCase());
  return name;
}

/**
 * Where each note goes in the backup, following the folders in the sidebar. Names that would clash in one folder get
 * (2), (3)... Returns the path of every note (ending in .html) from the backup's top folder, e.g. "Notes/Drafts/Rain.html".
 */
export function notePaths(nodes: BackupNode[], root = "Notes"): Map<string, string> {
  const ids = new Set(nodes.map((n) => n.id));
  const byParent = new Map<string | null, BackupNode[]>();
  for (const n of nodes) {
    // A missing or self-referencing parent puts the item at the top level.
    const parent = n.parentId && ids.has(n.parentId) && n.parentId !== n.id ? n.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(n);
    byParent.set(parent, list);
  }
  const out = new Map<string, string>();
  const seen = new Set<string>();

  const place = (parent: string | null, dir: string) => {
    const used = new Set<string>();
    const children = [...(byParent.get(parent) ?? [])].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    for (const child of children) {
      if (seen.has(child.id)) continue; // a loop of folders inside each other
      seen.add(child.id);
      if (child.kind === "folder") {
        const name = unique(safeName(child.name, "Untitled folder"), "", used);
        place(child.id, `${dir}/${name}`);
      } else {
        out.set(child.id, `${dir}/${unique(safeName(child.name), ".html", used)}`);
      }
    }
  };
  place(null, root);

  // Anything left over sits in a loop of folders that is cut off from the top. Keep its notes anyway.
  const used = new Set<string>();
  for (const n of nodes) {
    if (n.kind !== "folder" && !out.has(n.id)) out.set(n.id, `${root}/Recovered/${unique(safeName(n.name), ".html", used)}`);
  }
  return out;
}

const IMAGE_ID = "[a-f0-9]{32}";

/** The ids of the pictures a note uses. */
export function imageIdsIn(content: string): string[] {
  const ids = new Set<string>();
  for (const m of content.matchAll(new RegExp(`data-note-image="(${IMAGE_ID})"`, "g"))) ids.add(m[1]);
  return [...ids];
}

/** Points the pictures in a note at the files in the backup's Images folder. `depth` is how many folders deep the note is. */
export function rewriteImageSources(content: string, depth: number, fileFor: (id: string) => string | null): string {
  const up = "../".repeat(depth);
  return content.replace(new RegExp(`src="/api/drive/image\\?id=(${IMAGE_ID})"`, "g"), (whole, id: string) => {
    const file = fileFor(id);
    return file ? `src="${up}Images/${file}"` : whole;
  });
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PAGE_STYLE = `
  body { max-width: 42rem; margin: 2.5rem auto; padding: 0 1.25rem; font: 18px/1.7 Georgia, "Times New Roman", serif; color: #2b2622; background: #faf6ef; }
  h1.note-title { font-size: 2rem; line-height: 1.25; margin: 0 0 0.25rem; }
  p.tags { margin: 0 0 1.5rem; font: 14px/1.4 system-ui, sans-serif; color: #665c52; }
  img { max-width: 100%; height: auto; }
  figure { margin: 1.5rem 0; text-align: center; }
  figcaption { font-style: italic; font-size: 0.9em; color: #665c52; }
  blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid #2a6a65; color: #665c52; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #e3dacb; padding: 0.4rem 0.6rem; vertical-align: top; }
  hr { border: 0; border-top: 1px solid #8f8475; width: 40%; margin: 2rem auto; }
  ${indentCss("body")}
  p[data-caption] { font-size: 0.875em; color: #665c52; }
  ol.footnotes { font-size: 0.85em; color: #665c52; }
  sup a, ol.footnotes a { text-decoration: none; color: #2a6a65; }
  @media print { body { background: #fff; margin: 0; max-width: none; padding: 0; font-size: 12pt; } figure, table, blockquote, pre { break-inside: avoid; } h1, h2, h3 { break-after: avoid; } }
`;

/** Footnote marks are empty in the editor's HTML (the app draws the numbers). On a standalone page, number them and list them at the end. */
export function footnotesToHtml(body: string): string {
  const notes: string[] = [];
  const out = body.replace(/<sup\b[^>]*data-footnote-id=[^>]*>\s*<\/sup>/g, (tag) => {
    const text = /data-footnote="([^"]*)"/.exec(tag)?.[1] ?? "";
    notes.push(text);
    return `<sup><a href="#note-${notes.length}" id="ref-${notes.length}">${notes.length}</a></sup>`;
  });
  if (!notes.length) return body;
  const items = notes.map((t, i) => `<li id="note-${i + 1}">${t} <a href="#ref-${i + 1}">\u21a9</a></li>`).join("\n");
  return `${out}\n<hr>\n<ol class="footnotes">\n${items}\n</ol>`;
}

/** One note as a page you can open in any browser or word processor. The note's hidden settings are left out. */
export function noteHtml(note: { name: string; content: string }, rewrite: (html: string) => string): string {
  const { settings, markerLength } = readSettings(note.content);
  const body = footnotesToHtml(rewrite(markerLength ? note.content.slice(markerLength) : note.content));
  const title = escapeHtml(note.name || "Untitled");
  const tags = settings.tags.length ? `<p class="tags">${settings.tags.map((t) => `#${escapeHtml(t)}`).join("  ")}</p>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<h1 class="note-title">${title}</h1>
${tags}
${body}
</body>
</html>
`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "NeoNotes backup 2026-12-12", using the date on this device. */
export function backupFolderName(date: Date): string {
  return `NeoNotes backup ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
