import { Extension, InputRule } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { ARROW_LEFT, ARROW_RIGHT, ELLIPSIS, QUOTE, THREE_DOTS, smartQuote } from "./typographyRules";

/**
 * Smart typing, like Notion or Word:
 *  - " and ' become curly quotes (and apostrophes)
 *  - three dots (...) become an ellipsis (…)
 *  - -> and <- become arrows
 * Backspace straight after the change brings back what was typed. Nothing changes inside code.
 */
export const SmartTyping = Extension.create({
  name: "smartTyping",

  addInputRules() {
    const plain = (state: EditorState, at: number) => {
      const $at = state.doc.resolve(at);
      return !($at.parent.type.spec.code || $at.marks().some((m) => m.type.spec.code));
    };
    const swap = (find: RegExp, text: string) =>
      new InputRule({
        find,
        handler: ({ state, range }) => {
          if (!plain(state, range.from)) return null;
          state.tr.insertText(text, range.from, range.to);
        },
      });

    return [
      new InputRule({
        find: QUOTE,
        handler: ({ state, range, match }) => {
          if (!plain(state, range.from)) return null;
          const $from = state.doc.resolve(range.from);
          const offset = $from.parentOffset;
          // The character just before the quote, in the same paragraph. A picture or other non-text item counts as a break.
          const before = offset > 0 ? $from.parent.textBetween(offset - 1, offset, undefined, " ") : "";
          state.tr.insertText(smartQuote(match[0] as '"' | "'", before), range.from, range.to);
        },
      }),
      swap(THREE_DOTS, ELLIPSIS),
      swap(ARROW_RIGHT, "→"),
      swap(ARROW_LEFT, "←"),
    ];
  },
});
