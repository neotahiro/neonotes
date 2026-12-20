import type { Editor } from "@tiptap/core";
import { yearSuffixes } from "@/lib/citations/apa";
import { citationLabel, planSync, type CiteNodeInfo, type CiteOptions } from "@/lib/citations/inText";
import type { Library, Source } from "@/lib/citations/source";

/** The editor side of citations: finding them in the note, keeping them up to date, inserting and changing them. */

interface Found<T> { pos: number; attrs: T }

function scan(editor: Editor) {
  const cites: Found<CiteNodeInfo>[] = [];
  const lists: Found<{ sources: Source[] }>[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "citation") cites.push({ pos, attrs: node.attrs as CiteNodeInfo });
    else if (node.type.name === "referenceList") lists.push({ pos, attrs: node.attrs as { sources: Source[] } });
  });
  return { cites, lists };
}

/** The ids of the sources this note cites. */
export function citedIds(editor: Editor): string[] {
  const seen = new Set<string>();
  for (const c of scan(editor).cites) for (const id of c.attrs.ids) seen.add(id);
  return [...seen];
}

export function hasReferenceList(editor: Editor): boolean {
  return scan(editor).lists.length > 0;
}

/**
 * Makes every citation and reference list in the note match the library. Returns whether the note holds any,
 * and how many changed. Changes are not added to the undo history.
 */
export function syncCitations(editor: Editor, library: Library): { any: boolean; changed: number } {
  const { cites, lists } = scan(editor);
  if (!cites.length && !lists.length) return { any: false, changed: 0 };
  if (!editor.isEditable) return { any: true, changed: 0 };
  const plan = planSync(cites.map((c) => c.attrs), lists.map((l) => l.attrs.sources), library.items);
  const changed = plan.labels.length + plan.lists.length;
  if (changed) {
    const tr = editor.state.tr;
    for (const u of plan.labels) tr.setNodeMarkup(cites[u.index].pos, undefined, { ...cites[u.index].attrs, label: u.label });
    for (const u of plan.lists) tr.setNodeMarkup(lists[u.index].pos, undefined, { ...lists[u.index].attrs, sources: u.sources });
    tr.setMeta("addToHistory", false);
    editor.view.dispatch(tr);
  }
  return { any: true, changed };
}

/** Puts a citation of these sources at the cursor. */
export function insertCitation(editor: Editor, sources: Source[], o: CiteOptions): void {
  if (!sources.length) return;
  const single = sources.length === 1;
  const options: CiteOptions = { mode: o.mode, locator: single ? o.locator : "", prefix: o.mode === "paren" ? o.prefix : "", possessive: o.mode === "narr" && o.possessive === true };
  const attrs = { ids: sources.map((s) => s.id).slice(0, 20), ...options, label: citationLabel(sources, yearSuffixes(sources), options) };
  editor.chain().focus().insertContent({ type: "citation", attrs }).run();
}

export function insertReferenceList(editor: Editor): void {
  editor.chain().focus().insertContent({ type: "referenceList", attrs: { sources: [] } }).run();
}

/** The citation that is selected in the note (the one just clicked), if any. */
export function selectedCitation(editor: Editor): { pos: number; ids: string[]; options: CiteOptions } | null {
  const sel = editor.state.selection as { node?: { type: { name: string }; attrs: Record<string, unknown> }; from: number };
  if (!sel.node || sel.node.type.name !== "citation") return null;
  const a = sel.node.attrs as unknown as CiteNodeInfo;
  return { pos: sel.from, ids: a.ids, options: { mode: a.mode, locator: a.locator, prefix: a.prefix, possessive: a.possessive === true } };
}

/** Changes the selected citation (how it is written, the page, the words before it). The text is refreshed straight away. */
export function changeSelectedCitation(editor: Editor, library: Library, patch: Partial<CiteOptions>): void {
  const sel = selectedCitation(editor);
  if (!sel) return;
  const node = editor.state.doc.nodeAt(sel.pos);
  if (!node) return;
  const options = { ...sel.options, ...patch };
  if (options.mode !== "paren") options.prefix = "";
  if (options.mode !== "narr") options.possessive = false;
  const tr = editor.state.tr.setNodeMarkup(sel.pos, undefined, { ...node.attrs, ...options });
  editor.view.dispatch(tr);
  syncCitations(editor, library);
  editor.commands.setNodeSelection(sel.pos); // keep it selected, so the panel keeps showing it
}

export function removeSelectedCitation(editor: Editor): void {
  if (selectedCitation(editor)) editor.chain().focus().deleteSelection().run();
}

/**
 * Takes you to a citation of this source in the note: selects it and brings it to the middle of the screen.
 * Each call goes on to the next one in the note, and after the last it starts again. Returns false if the note has none.
 */
export function jumpToCitation(editor: Editor, sourceId: string): boolean {
  const found = scan(editor).cites.filter((c) => c.attrs.ids.includes(sourceId));
  if (!found.length) return false;
  const from = editor.state.selection.from;
  const next = found.find((c) => c.pos > from) ?? found[0];
  // Selecting it also opens a folded section that hides it.
  editor.chain().focus(null, { scrollIntoView: false }).setNodeSelection(next.pos).run();
  const el = editor.view.nodeDOM(next.pos);
  const target = el instanceof HTMLElement ? el : null;
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  return true;
}
