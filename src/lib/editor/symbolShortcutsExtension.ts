import { Extension, InputRule } from "@tiptap/core";
import { SYMBOL_RULES } from "./symbolRules";

interface Options {
  /** The shortcuts are off unless switched on in the settings. */
  isEnabled: () => boolean;
}

/**
 * Optional typing shortcuts: (c) ©, (r) ®, (tm) ™, +/- ±, != ≠, <= ≤, >= ≥, and 1/2 ½ (also ⅓ ⅔ ¼ ¾).
 * Backspace straight after the change brings back what was typed. Nothing changes inside code.
 */
export const SymbolShortcuts = Extension.create<Options>({
  name: "symbolShortcuts",

  addOptions() {
    return { isEnabled: () => false };
  },

  addInputRules() {
    const options = this.options;
    return SYMBOL_RULES.map(
      (rule) =>
        new InputRule({
          find: rule.find,
          handler: ({ state, range, match }) => {
            if (!options.isEnabled()) return null;
            const $at = state.doc.resolve(range.from);
            if ($at.parent.type.spec.code || $at.marks().some((m) => m.type.spec.code)) return null;
            const keep = match[1] ?? "";
            state.tr.insertText(rule.text(match as RegExpExecArray), range.from + keep.length, range.to);
          },
        }),
    );
  },
});
