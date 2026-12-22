/** The optional typing shortcuts: (c) becomes ©, 1/2 becomes ½, and so on. No editor needed, so they can be tested on their own. */

export interface SymbolRule {
  /** Matches the end of what was just typed. Group 1 (if any) is text to keep in front of the change. */
  find: RegExp;
  /** What takes the place of the rest of the match. */
  text: (m: RegExpExecArray) => string;
}

const FRACTIONS: Record<string, string> = { "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾" };

export const SYMBOL_RULES: SymbolRule[] = [
  { find: /()\(c\)$/i, text: () => "©" },
  { find: /()\(r\)$/i, text: () => "®" },
  { find: /()\(tm\)$/i, text: () => "™" },
  { find: /()\+\/-$/, text: () => "±" },
  { find: /()!=$/, text: () => "≠" },
  { find: /()<=$/, text: () => "≤" },
  { find: /()>=$/, text: () => "≥" },
  // Fractions change when the space after them is typed, so 1/20 and 2021/1/2 are left alone.
  { find: /(^|[\s(])(1\/2|1\/3|2\/3|1\/4|3\/4)(\s)$/, text: (m) => `${FRACTIONS[m[2]]}${m[3]}` },
];

/** What typing this character does to the text before it, or null when no shortcut applies. Used by the tests. */
export function applySymbolShortcut(textBeforeAndTyped: string): string | null {
  for (const rule of SYMBOL_RULES) {
    const m = rule.find.exec(textBeforeAndTyped);
    if (!m) continue;
    const keep = m[1] ?? "";
    return textBeforeAndTyped.slice(0, m.index) + keep + rule.text(m);
  }
  return null;
}
