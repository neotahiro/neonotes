import Table from "@tiptap/extension-table";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";
import { Decoration, DecorationSet, type EditorView, type NodeView } from "@tiptap/pm/view";
import { columnShares, evenShares, MIN_COL_PX, moveBoundary, percent, type CellInfo } from "./tableWidths";

/**
 * Word-style column resizing: drag the line between two columns and only those two change, so the table stays
 * the width of the page. Mouse and touch. (TipTap's own resizing is mouse only and saves fixed pixel widths.)
 */

const rowsOf = (table: PMNode): CellInfo[][] => {
  const rows: CellInfo[][] = [];
  table.forEach((row) => {
    const cells: CellInfo[] = [];
    row.forEach((cell) => cells.push({ colspan: cell.attrs.colspan ?? 1, rowspan: cell.attrs.rowspan ?? 1, widths: cell.attrs.colwidth ?? [] }));
    rows.push(cells);
  });
  return rows;
};

/** The table drawn in the editor, with its <col> widths kept up to date. */
class ResizableTableView implements NodeView {
  dom: HTMLTableElement;
  contentDOM: HTMLTableSectionElement;
  private colgroup: HTMLTableColElement;

  constructor(private node: PMNode) {
    this.dom = document.createElement("table");
    this.colgroup = this.dom.appendChild(document.createElement("colgroup"));
    this.contentDOM = this.dom.appendChild(document.createElement("tbody"));
    this.draw();
  }

  private draw() {
    const shares = columnShares(rowsOf(this.node));
    setCols(this.dom, shares ?? evenShares(TableMap.get(this.node).width), shares !== null);
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.draw();
    return true;
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    return mutation.type !== "selection" && (mutation.target === this.dom || this.colgroup.contains(mutation.target));
  }
}

function setCols(table: HTMLTableElement, shares: number[], sized: boolean) {
  const group = table.querySelector(":scope > colgroup");
  if (!group) return;
  while (group.children.length > shares.length) group.lastChild!.remove();
  while (group.children.length < shares.length) group.appendChild(document.createElement("col"));
  shares.forEach((s, i) => { (group.children[i] as HTMLElement).style.width = sized ? percent(s) : ""; });
}

/** The table around a position, and where it starts. */
function tableAt(state: EditorState, pos: number) {
  const $pos = state.doc.resolve(pos);
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.spec.tableRole === "table") return { table: $pos.node(d), start: $pos.start(d), pos: $pos.before(d), depth: d };
  }
  return null;
}

/** Saves the widths on every cell (or clears them when `shares` is null), as one step that Undo reverses. */
function writeWidths(view: EditorView, start: number, table: PMNode, shares: number[] | null) {
  const map = TableMap.get(table);
  const tr = view.state.tr;
  const done = new Set<number>();
  for (const offset of map.map) {
    if (done.has(offset)) continue;
    done.add(offset);
    const cell = table.nodeAt(offset);
    if (!cell) continue;
    const { left, right } = map.findCell(offset);
    const colwidth = shares ? shares.slice(left, right).map((s) => Math.max(1, Math.round(s * 10))) : null;
    tr.setNodeMarkup(start + offset, null, { ...cell.attrs, colwidth });
  }
  if (tr.docChanged) view.dispatch(tr);
}

/** The draggable strip on the right edge of a cell. */
function grip(view: EditorView, getPos: () => number | undefined): HTMLElement {
  const el = document.createElement("span");
  el.className = "col-grip";
  el.contentEditable = "false";
  el.setAttribute("aria-hidden", "true");
  el.addEventListener("pointerdown", (down) => {
    if (down.button !== 0 || !view.editable) return;
    const at = getPos();
    const found = at === undefined ? null : tableAt(view.state, at);
    const dom = el.closest("table");
    if (at === undefined || !found || !dom) return;
    down.preventDefault(); // keeps the cursor (and the phone keyboard) where it is
    const $at = view.state.doc.resolve(at);
    const map = TableMap.get(found.table);
    const left = map.findCell($at.before(found.depth + 2) - found.start).right - 1;
    const saved = columnShares(rowsOf(found.table));
    const from = saved ?? evenShares(map.width);
    const width = dom.getBoundingClientRect().width || 1;
    const min = Math.min((MIN_COL_PX / width) * 100, 100 / map.width);
    let next = from;

    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      next = moveBoundary(from, left, ((e.clientX - down.clientX) / width) * 100, min);
      setCols(dom, next, true);
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      el.classList.remove("is-dragging");
      document.documentElement.classList.remove("col-resizing");
      // The note may have changed under the finger (another device); only save if it is still the same table.
      const unchanged = !view.isDestroyed && view.state.doc.nodeAt(found.pos) === found.table;
      const moved = next.some((s, i) => Math.abs(s - from[i]) > 0.05);
      if (e.type === "pointerup" && unchanged && moved) writeWidths(view, found.start, found.table, next);
      else setCols(dom, from, saved !== null);
    };
    el.classList.add("is-dragging");
    document.documentElement.classList.add("col-resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  });
  return el;
}

function decorate(state: EditorState): DecorationSet {
  const out: Decoration[] = [];
  const { $from } = state.selection;
  state.doc.descendants((node, pos) => {
    if (node.type.spec.tableRole !== "table") return !node.isTextblock;
    const map = TableMap.get(node);
    // On a touch screen the strips only work in the table you are in, so scrolling past a table can't resize it.
    if ($from.pos > pos && $from.pos < pos + node.nodeSize) out.push(Decoration.node(pos, pos + node.nodeSize, { class: "has-cursor" }));
    const done = new Set<number>();
    for (const offset of map.map) {
      if (done.has(offset)) continue;
      done.add(offset);
      const cell = node.nodeAt(offset);
      if (!cell || map.findCell(offset).right >= map.width) continue; // no line after the last column
      out.push(Decoration.widget(pos + 1 + offset + cell.nodeSize - 1, grip, { side: 1, ignoreSelection: true, stopEvent: () => true, key: "col-grip" }));
    }
    return true; // tables inside tables
  });
  return DecorationSet.create(state.doc, out);
}

export const ResizableTable = Table.extend({
  // What is saved. An unresized table is written exactly as before, so opening an old note doesn't change it.
  renderHTML(props) {
    const shares = columnShares(rowsOf(props.node));
    if (!shares) return this.parent!(props);
    return ["table", props.HTMLAttributes, ["colgroup", {}, ...shares.map((s) => ["col", { style: `width: ${percent(s)}` }])], ["tbody", 0]];
  },
  addNodeView() {
    return ({ node }) => new ResizableTableView(node);
  },
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({ key: new PluginKey("columnGrips"), props: { decorations: decorate } }),
    ];
  },
});

/** Whether the table the cursor is in has been resized. */
export function hasColumnWidths(editor: Editor): boolean {
  const found = tableAt(editor.state, editor.state.selection.from);
  return !!found && columnShares(rowsOf(found.table)) !== null;
}

/** Back to equal columns for the table the cursor is in. */
export function evenColumns(editor: Editor): void {
  const found = tableAt(editor.state, editor.state.selection.from);
  if (found) writeWidths(editor.view, found.start, found.table, null);
}
