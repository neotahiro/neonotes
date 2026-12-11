import { Extension, InputRule } from "@tiptap/core";
import { EM_DASH, EM_DASH_THEN_DASH, TWO_DASHES } from "./dashRules";

/**
 * Dash shortcuts, like Notion:
 *  - two dashes (--) become an em dash (—)
 *  - a third dash typed right after that em dash, at the start of a line, turns the line into a divider
 * Backspace straight after the change brings back what was typed. Nothing changes inside code.
 */
export const DashShortcuts = Extension.create({
  name: "dashShortcuts",

  addInputRules() {
    return [
      new InputRule({
        find: TWO_DASHES,
        handler: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.spec.code || $from.marks().some((m) => m.type.spec.code)) return null;
          state.tr.insertText(EM_DASH, range.from, range.to);
        },
      }),
      // The editor's own divider rule also understands "—-". This one makes sure of it.
      new InputRule({
        find: EM_DASH_THEN_DASH,
        handler: ({ state, range, chain }) => {
          if (state.doc.resolve(range.from).parent.type.name !== "paragraph") return null;
          chain().deleteRange(range).setHorizontalRule().run();
        },
      }),
    ];
  },
});
