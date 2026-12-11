import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { collectMatches, type DocNodeLike, type FindOptions, type Match } from "./findMatches";

export interface FindState extends FindOptions {
  matches: Match[];
  /** Which match is the current one (-1 when there are none). */
  current: number;
  decorations: DecorationSet;
}

export const findKey = new PluginKey<FindState>("neonotesFind");

type FindMeta =
  | { type: "options"; options: FindOptions }
  | { type: "current"; index: number }
  | { type: "seek"; pos: number }
  | { type: "clear" };

const EMPTY: FindState = { query: "", matchCase: false, wholeWord: false, matches: [], current: -1, decorations: DecorationSet.empty };

function decorate(doc: PMNode, matches: Match[], current: number): DecorationSet {
  if (matches.length === 0) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? "find-match find-match-current" : "find-match" })),
  );
}

/** Looks for the options in the document and picks the current match with `pick`. */
function make(doc: PMNode, options: FindOptions, pick: (matches: Match[]) => number): FindState {
  const matches = collectMatches(doc as unknown as DocNodeLike, options);
  const current = matches.length ? Math.min(Math.max(pick(matches), 0), matches.length - 1) : -1;
  return { ...options, matches, current, decorations: decorate(doc, matches, current) };
}

/** Find and replace. Highlights matches in the open note; the Find bar drives it through the functions below. */
export const FindReplace = Extension.create({
  name: "findReplace",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => EMPTY,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(findKey) as FindMeta | undefined;
            if (meta?.type === "clear") return EMPTY;
            if (meta?.type === "options") {
              // Start at the first match from the cursor onwards (or the first one in the note).
              const from = state.selection.from;
              return make(state.doc, meta.options, (ms) => Math.max(0, ms.findIndex((m) => m.from >= from)));
            }
            if (tr.docChanged && prev.query) {
              if (meta?.type === "seek") {
                const pos = meta.pos;
                return make(state.doc, prev, (ms) => Math.max(0, ms.findIndex((m) => m.from >= pos)));
              }
              return make(state.doc, prev, () => prev.current);
            }
            if (meta?.type === "current") {
              return { ...prev, current: meta.index, decorations: decorate(state.doc, prev.matches, meta.index) };
            }
            return prev;
          },
        },
        props: {
          decorations: (state) => findKey.getState(state)?.decorations ?? null,
        },
      }),
    ];
  },
});

export function getFind(editor: Editor): FindState | undefined {
  return findKey.getState(editor.state);
}

/** Scrolls the current match to the middle of the screen. */
function reveal(editor: Editor) {
  const s = getFind(editor);
  if (!s || s.current < 0) return;
  try {
    const { node } = editor.view.domAtPos(s.matches[s.current].from);
    const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
    el?.scrollIntoView?.({ block: "center", inline: "nearest" });
  } catch { /* the match is not on the screen yet: nothing to scroll to */ }
}

/** Starts or updates a search. An empty query clears the highlights. */
export function setFind(editor: Editor, options: FindOptions) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { type: "options", options } satisfies FindMeta));
  reveal(editor);
}

/** Removes the highlights. */
export function clearFind(editor: Editor) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { type: "clear" } satisfies FindMeta));
}

/** Closing the bar leaves the cursor at the match you were on, so you can carry on writing from there. */
export function closeFind(editor: Editor, focus: boolean) {
  if (editor.isDestroyed) return;
  const s = getFind(editor);
  const tr = editor.state.tr.setMeta(findKey, { type: "clear" } satisfies FindMeta);
  if (s && s.current >= 0) tr.setSelection(TextSelection.create(tr.doc, s.matches[s.current].to));
  editor.view.dispatch(tr);
  if (focus) editor.commands.focus();
}

/** Moves to the next (1) or previous (-1) match, going round at the ends. */
export function stepFind(editor: Editor, direction: 1 | -1) {
  const s = getFind(editor);
  if (!s || s.matches.length === 0) return;
  const index = (s.current + direction + s.matches.length) % s.matches.length;
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { type: "current", index } satisfies FindMeta));
  reveal(editor);
}

/** Puts `text` in place of the range. The new text looks like the first letter it replaces (bold, colour, and so on). */
function replaceRange(tr: Transaction, from: number, to: number, text: string) {
  if (!text) return tr.delete(from, to);
  const marks = tr.doc.resolve(from).nodeAfter?.marks ?? [];
  return tr.replaceWith(from, to, tr.doc.type.schema.text(text, marks));
}

/** Replaces the current match, then moves on to the next one. Returns false when there is nothing to replace. */
export function replaceCurrent(editor: Editor, text: string): boolean {
  const s = getFind(editor);
  if (!s || s.current < 0) return false;
  const match = s.matches[s.current];
  const tr = editor.state.tr;
  replaceRange(tr, match.from, match.to, text);
  tr.setMeta(findKey, { type: "seek", pos: match.from + text.length } satisfies FindMeta);
  editor.view.dispatch(tr);
  reveal(editor);
  return true;
}

/** Replaces every match in one step (so one Undo brings them all back). Returns how many were replaced. */
export function replaceAll(editor: Editor, text: string): number {
  const s = getFind(editor);
  if (!s || s.matches.length === 0) return 0;
  const tr = editor.state.tr;
  // From the end to the start, so the earlier positions stay right.
  for (let i = s.matches.length - 1; i >= 0; i--) replaceRange(tr, s.matches[i].from, s.matches[i].to, text);
  editor.view.dispatch(tr);
  return s.matches.length;
}
