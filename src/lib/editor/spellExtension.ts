import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Checker } from "@/lib/spell/checker";
import { findMisspellings, type Misspelling, type SpellNodeLike } from "@/lib/spell/doc";

export interface SpellClick {
  word: string;
  from: number;
  to: number;
  rect: { left: number; top: number; bottom: number };
}

export interface SpellOptions {
  getChecker: () => Checker | null;
  isEnabled: () => boolean;
  /** The misspelled words found in the note (after every scan). */
  onErrors: (errors: Misspelling[]) => void;
  /** A marked word was clicked (or null: the popup should close). */
  onPick: (click: SpellClick | null) => void;
}

const key = new PluginKey<DecorationSet>("neonotesSpell");
const DELAY = 250;

/** Replaces a word and keeps its bold, italics and so on. */
export function replaceWord(editor: Editor, from: number, to: number, text: string): void {
  const marks = editor.state.doc.resolve(from).nodeAfter?.marks ?? [];
  editor.view.dispatch(editor.state.tr.replaceWith(from, to, editor.schema.text(text, marks)));
  editor.view.focus();
}

/** Marks misspelled words with a wavy line. Scans a moment after you stop typing, never while a word is half-written. */
export const SpellCheck = Extension.create<SpellOptions, { rebuild: () => void }>({
  name: "spellCheck",
  addOptions() {
    return { getChecker: () => null, isEnabled: () => false, onErrors: () => undefined, onPick: () => undefined };
  },
  addStorage() {
    return { rebuild: () => undefined };
  },
  addProseMirrorPlugins() {
    const options = this.options;
    const storage = this.storage;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const meta = tr.getMeta(key) as { errors: Misspelling[] } | undefined;
            if (meta) {
              return DecorationSet.create(
                tr.doc,
                meta.errors.map((e) => Decoration.inline(e.from, e.to, { class: "spell-error" }, { word: e.word })),
              );
            }
            return tr.docChanged ? set.map(tr.mapping, tr.doc) : set;
          },
        },
        props: {
          decorations: (state) => key.getState(state),
          handleClick(view, pos) {
            const set = key.getState(view.state);
            const hit = set?.find(pos, pos).find((d) => d.from <= pos && pos <= d.to);
            if (!hit) { options.onPick(null); return false; }
            const a = view.coordsAtPos(hit.from);
            const b = view.coordsAtPos(hit.to, -1);
            options.onPick({
              word: (hit.spec as { word: string }).word,
              from: hit.from,
              to: hit.to,
              rect: { left: a.left, top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) },
            });
            return false;
          },
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          let typing = false;
          const scan = () => {
            timer = undefined;
            const checker = options.getChecker();
            const on = options.isEnabled() && !!checker;
            const sel = view.state.selection;
            const caret = typing && sel.empty ? sel.from : null;
            typing = false;
            const errors = on && checker ? findMisspellings(view.state.doc as unknown as SpellNodeLike, checker, caret) : [];
            const current = key.getState(view.state);
            if (!on && current && current === DecorationSet.empty) { options.onErrors([]); return; }
            view.dispatch(view.state.tr.setMeta(key, { errors }).setMeta("addToHistory", false));
            options.onErrors(errors);
          };
          const schedule = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(scan, DELAY);
          };
          storage.rebuild = () => { typing = false; schedule(); };
          schedule();
          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc) { typing = true; options.onPick(null); schedule(); }
              else if (!v.state.selection.eq(prev.selection)) schedule();
            },
            destroy() {
              if (timer) clearTimeout(timer);
              storage.rebuild = () => undefined;
            },
          };
        },
      }),
    ];
  },
});
