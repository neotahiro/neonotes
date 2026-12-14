import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { foldables, foldsHiding, hiddenBlocks, pruneKeys, topBlocks, type FoldDocLike, type Foldable } from "./folds";

export interface FoldOptions {
  /** The headings that start out folded (remembered from last time). */
  initial: () => string[];
  /** Called when the set of folded sections changes, with the keys worth remembering. */
  onChange: (keys: string[]) => void;
}

interface FoldState {
  folded: ReadonlySet<string>;
  decorations: DecorationSet;
}
type FoldMeta = { toggle?: string; all?: "fold" | "unfold"; open?: string[] };

const key = new PluginKey<FoldState>("neonotesFolds");
const asDoc = (state: EditorState) => state.doc as unknown as FoldDocLike;

function build(state: EditorState, folded: ReadonlySet<string>): DecorationSet {
  const blocks = topBlocks(asDoc(state));
  const hidden = hiddenBlocks(blocks, folded);
  const decos: Decoration[] = [];
  blocks.forEach((b, i) => { if (hidden.has(i)) decos.push(Decoration.node(b.from, b.to, { class: "fold-hidden" })); });
  for (const f of foldables(blocks, folded)) {
    const b = blocks[f.index];
    decos.push(Decoration.node(b.from, b.to, { class: f.folded ? "fold-head is-folded" : "fold-head" }));
    decos.push(
      Decoration.widget(
        b.from + 1,
        (view) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "fold-toggle";
          button.contentEditable = "false";
          button.setAttribute("aria-label", f.folded ? "Unfold this section" : "Fold this section");
          button.setAttribute("aria-expanded", String(!f.folded));
          button.addEventListener("mousedown", (e) => e.preventDefault()); // keep the cursor where it is
          button.addEventListener("click", (e) => { e.preventDefault(); applyFolds(view.state, view.dispatch.bind(view), { toggle: f.key }); });
          return button;
        },
        { side: -1, key: `fold:${f.key}:${f.folded}`, ignoreSelection: true, stopEvent: () => true },
      ),
    );
  }
  return DecorationSet.create(state.doc, decos);
}

function nextFolded(state: EditorState, current: ReadonlySet<string>, meta: FoldMeta): ReadonlySet<string> {
  if (meta.all === "unfold") return current.size ? new Set() : current;
  if (meta.all === "fold") return new Set(foldables(topBlocks(asDoc(state)), new Set()).map((f) => f.key));
  const next = new Set(current);
  if (meta.toggle !== undefined) { if (!next.delete(meta.toggle)) next.add(meta.toggle); }
  for (const k of meta.open ?? []) next.delete(k);
  return next.size === current.size && [...next].every((k) => current.has(k)) ? current : next;
}

/** Folds or unfolds, and moves the cursor onto the heading if it would otherwise end up in hidden text. */
function applyFolds(state: EditorState, dispatch: (tr: Transaction) => void, meta: FoldMeta): void {
  const current = key.getState(state)?.folded ?? new Set<string>();
  const next = nextFolded(state, current, meta);
  if (next === current) return;
  const tr = state.tr.setMeta(key, meta).setMeta("addToHistory", false);
  const blocks = topBlocks(asDoc(state));
  const hidden = hiddenBlocks(blocks, next);
  const at = blocks.findIndex((b) => state.selection.head >= b.from && state.selection.head <= b.to);
  const head = hidden.get(at);
  if (head !== undefined) tr.setSelection(TextSelection.create(tr.doc, blocks[head].to - 1));
  dispatch(tr);
}

export const Folds = Extension.create<FoldOptions>({
  name: "folds",
  addOptions() {
    return { initial: () => [], onChange: () => undefined };
  },
  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin<FoldState>({
        key,
        state: {
          init(_config, state) {
            const folded = new Set(options.initial());
            return { folded, decorations: build(state, folded) };
          },
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(key) as FoldMeta | undefined;
            const folded = meta ? nextFolded(state, value.folded, meta) : value.folded;
            if (!meta && !tr.docChanged) return value;
            return { folded, decorations: build(state, folded) };
          },
        },
        props: { decorations: (state) => key.getState(state)?.decorations },
        // When the cursor lands in hidden text (a search, the outline, Enter after a folded heading), open that section.
        appendTransaction(trs, _old, state) {
          if (trs.some((t) => t.getMeta(key))) return null;
          if (!trs.some((t) => t.selectionSet || t.docChanged)) return null;
          const folded = key.getState(state)?.folded;
          if (!folded?.size) return null;
          const open = foldsHiding(topBlocks(asDoc(state)), folded, state.selection.head);
          return open.length ? state.tr.setMeta(key, { open } satisfies FoldMeta).setMeta("addToHistory", false) : null;
        },
        view() {
          return {
            update(view, prev) {
              const a = key.getState(prev)?.folded;
              const b = key.getState(view.state)?.folded;
              if (a !== b && b) options.onChange(pruneKeys(topBlocks(asDoc(view.state)), b));
            },
          };
        },
      }),
    ];
  },
});

/** The foldable headings of the note and whether each is folded now. */
export function foldInfo(editor: Editor): Foldable[] {
  const folded = key.getState(editor.state)?.folded ?? new Set<string>();
  return foldables(topBlocks(asDoc(editor.state)), folded);
}

export const sameFoldInfo = (a: Foldable[], b: Foldable[]): boolean =>
  a.length === b.length && a.every((f, i) => f.key === b[i].key && f.pos === b[i].pos && f.folded === b[i].folded);

export function toggleFold(editor: Editor, foldKey: string): void {
  applyFolds(editor.state, (tr) => editor.view.dispatch(tr), { toggle: foldKey });
}

export function foldAll(editor: Editor, mode: "fold" | "unfold"): void {
  applyFolds(editor.state, (tr) => editor.view.dispatch(tr), { all: mode });
}

