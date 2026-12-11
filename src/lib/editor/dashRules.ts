/** The pure parts of the dash shortcuts (no editor needed, so they can be tested on their own). */

export const EM_DASH = "—";

/** Two dashes just typed, as the last thing before the cursor. */
export const TWO_DASHES = /--$/;

/** An em dash followed by one more dash, and nothing else in the line. Typing a third dash after an em dash gives a divider. */
export const EM_DASH_THEN_DASH = /^—-$/;
