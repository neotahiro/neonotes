/** The pure parts of indenting (no editor needed, so they can be tested on their own). */

/** How many steps a paragraph can be pushed in. */
export const INDENT_MAX = 8;
/** How far one step moves the text, in em (about half an inch at the normal text size). */
export const INDENT_STEP_EM = 2;

/** The indent after one more (+1) or one fewer (-1) step, kept between 0 and the maximum. Bad input counts as 0. */
export function nextIndent(level: unknown, delta: 1 | -1): number {
  const now = typeof level === "number" && Number.isFinite(level) ? Math.round(level) : 0;
  return Math.min(INDENT_MAX, Math.max(0, now + delta));
}

/** Reads a saved indent (from the note's HTML) safely. */
export function cleanIndent(raw: unknown): number {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : 0;
  return Number.isFinite(n) ? Math.min(INDENT_MAX, Math.max(0, Math.round(n))) : 0;
}

/** Special paragraph indents: "hanging" (first line out, the rest in, as APA reference lists need) and "first" (first line in). */
export type IndentStyle = "none" | "hanging" | "first";

export function cleanIndentStyle(raw: unknown): IndentStyle {
  return raw === "hanging" || raw === "first" ? raw : "none";
}

/** Pressing the same special indent again turns it off. */
export function toggleIndentStyle(current: IndentStyle, wanted: "hanging" | "first"): IndentStyle {
  return current === wanted ? "none" : wanted;
}

/** CSS that gives each indent step its space. Used by the editor, printing and exported pages. */
export function indentCss(scope: string): string {
  const steps = Array.from({ length: INDENT_MAX }, (_, i) => `${scope} [data-indent="${i + 1}"] { margin-left: ${(i + 1) * INDENT_STEP_EM}em; }`);
  return [
    ...steps,
    `${scope} [data-indent-style="hanging"] { padding-left: ${INDENT_STEP_EM}em; text-indent: -${INDENT_STEP_EM}em; }`,
    `${scope} [data-indent-style="first"] { text-indent: ${INDENT_STEP_EM}em; }`,
  ].join("\n");
}
