import { Extension, type CommandProps, type Editor } from "@tiptap/core";
import { cleanIndent, cleanIndentStyle, nextIndent, toggleIndentStyle, type IndentStyle } from "./indent";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    indent: {
      /** Pushes the paragraphs and headings in the selection one step in (list items are handled by the list). */
      increaseIndent: () => ReturnType;
      decreaseIndent: () => ReturnType;
      /** Hanging indent (APA references) or first-line indent for the paragraphs in the selection. Again turns it off. */
      toggleIndentStyle: (style: "hanging" | "first") => ReturnType;
    };
  }
}

const TYPES = ["paragraph", "heading"];
const LIST_ITEMS = ["listItem", "taskItem"];

/**
 * Indent for paragraphs and headings (lists indent by nesting, which TipTap already does).
 * The indent is saved in the note as data-indent="1".."8". Ctrl/Cmd + ] and [ indent and unindent.
 */
export const Indent = Extension.create({
  name: "indent",

  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => cleanIndent(el.getAttribute("data-indent")),
            renderHTML: (attrs) => (attrs.indent > 0 ? { "data-indent": String(attrs.indent) } : {}),
          },
        },
      },
      {
        types: ["paragraph"],
        attributes: {
          indentStyle: {
            default: "none",
            parseHTML: (el) => cleanIndentStyle(el.getAttribute("data-indent-style")),
            renderHTML: (attrs) => (attrs.indentStyle && attrs.indentStyle !== "none" ? { "data-indent-style": String(attrs.indentStyle) } : {}),
          },
        },
      },
    ];
  },

  addCommands() {
    const change = (delta: 1 | -1) => () => ({ state, dispatch }: CommandProps) => {
      const { from, to } = state.selection;
      const tr = state.tr;
      let changed = false;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (!TYPES.includes(node.type.name)) return true;
        // A paragraph inside a list item is indented by the list, not here.
        if (LIST_ITEMS.includes(state.doc.resolve(pos).parent.type.name)) return false;
        const level = cleanIndent(node.attrs.indent);
        const next = nextIndent(level, delta);
        if (next !== level) {
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
          changed = true;
        }
        return false;
      });
      if (changed && dispatch) dispatch(tr);
      return changed;
    };
    const style = (wanted: "hanging" | "first") => ({ state, dispatch }: CommandProps) => {
      const { from, to } = state.selection;
      const targets: { pos: number; attrs: Record<string, unknown>; style: IndentStyle }[] = [];
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name !== "paragraph") return true;
        if (LIST_ITEMS.includes(state.doc.resolve(pos).parent.type.name)) return false;
        targets.push({ pos, attrs: node.attrs, style: cleanIndentStyle(node.attrs.indentStyle) });
        return false;
      });
      if (!targets.length) return false;
      const next = toggleIndentStyle(targets[0].style, wanted);
      if (dispatch) {
        const tr = state.tr;
        for (const t of targets) tr.setNodeMarkup(t.pos, undefined, { ...t.attrs, indentStyle: next });
        dispatch(tr);
      }
      return true;
    };
    return { increaseIndent: change(1), decreaseIndent: change(-1), toggleIndentStyle: style };
  },

  addKeyboardShortcuts() {
    const go = (delta: 1 | -1) => () => {
      const e = this.editor;
      const inList = LIST_ITEMS.some((t) => e.isActive(t));
      if (inList) {
        const type = e.isActive("taskItem") ? "taskItem" : "listItem";
        return delta === 1 ? e.commands.sinkListItem(type) : e.commands.liftListItem(type);
      }
      return delta === 1 ? e.commands.increaseIndent() : e.commands.decreaseIndent();
    };
    return { "Mod-]": go(1), "Mod-[": go(-1) };
  },
});

/** What the toolbar's Indent and Unindent buttons do: lists nest, everything else moves in or out one step. */
export function runIndent(editor: Editor, delta: 1 | -1): boolean {
  const type = editor.isActive("taskItem") ? "taskItem" : editor.isActive("listItem") ? "listItem" : null;
  const chain = editor.chain().focus();
  if (type) return delta === 1 ? chain.sinkListItem(type).run() : chain.liftListItem(type).run();
  return delta === 1 ? chain.increaseIndent().run() : chain.decreaseIndent().run();
}
