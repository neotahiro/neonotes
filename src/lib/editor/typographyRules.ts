/** The pure parts of smart typing (curly quotes, ellipsis, arrows). No editor needed, so they can be tested on their own. */

export const ELLIPSIS = "…";
export const THREE_DOTS = /\.\.\.$/;
export const ARROW_RIGHT = /->$/;
export const ARROW_LEFT = /<-$/;
/** A quote mark just typed. */
export const QUOTE = /["']$/;

/** Characters after which a quote opens something (rather than closes it). */
const OPENERS = /[\s([{<—–‒/“‘«-]/;

/**
 * The curly version of a straight quote, from the character just before it.
 * Nothing before it, a space, an opening bracket or a dash means the quote opens. Anything else closes
 * (which also makes an apostrophe in don't or it's come out right).
 */
export function smartQuote(typed: '"' | "'", before: string): string {
  const opens = before === "" || OPENERS.test(before);
  if (typed === '"') return opens ? "“" : "”";
  return opens ? "‘" : "’";
}
