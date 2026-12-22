/** Raised and lowered text for exports that have no formatting: x² and H₂O when every character has a small form. */

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ",
};
const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", s: "ₛ", t: "ₜ", x: "ₓ",
};

function convert(text: string, map: Record<string, string>): string | null {
  let out = "";
  for (const ch of text) {
    const to = map[ch];
    if (!to) return null;
    out += to;
  }
  return out;
}

/** "2" becomes "²". Null when some character has no raised form. */
export const toSuperscript = (text: string): string | null => (text ? convert(text, SUP) : null);
/** "2" becomes "₂". Null when some character has no lowered form. */
export const toSubscript = (text: string): string | null => (text ? convert(text, SUB) : null);

/** How raised or lowered text is written in a Markdown or plain-text export. */
export function scriptText(text: string, kind: "sup" | "sub", markdown: boolean): string {
  if (!text.trim()) return text;
  if (markdown) return `<${kind}>${text}</${kind}>`;
  const small = kind === "sup" ? toSuperscript(text) : toSubscript(text);
  return small ?? (kind === "sup" ? `^(${text})` : `_(${text})`);
}
