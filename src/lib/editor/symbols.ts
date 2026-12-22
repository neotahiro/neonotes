/** The symbols in the picker, how they are found by name, and the "recent" list. No editor needed, so this can be tested on its own. */

export interface Symbol1 { c: string; n: string }
export interface SymbolGroup { id: string; label: string; items: Symbol1[] }

/** "c|name" pairs make the lists below easy to read and to extend. */
const list = (rows: string): Symbol1[] =>
  rows.trim().split(/\n/).flatMap((line) => line.split(";")).map((x) => x.trim()).filter(Boolean).map((x) => {
    const at = x.indexOf("|");
    return { c: x.slice(0, at), n: x.slice(at + 1) };
  });

export const SYMBOL_GROUPS: SymbolGroup[] = [
  {
    id: "math", label: "Math",
    items: list(`
±|plus minus; ∓|minus plus; ×|multiplication times; ÷|division; ·|middle dot multiply; ∗|asterisk operator; −|minus sign
=|equals; ≠|not equal; ≈|approximately equal; ≃|asymptotically equal; ≡|identical congruent; ≢|not identical; ∝|proportional to
<|less than; >|greater than; ≤|less than or equal; ≥|greater than or equal; ≪|much less than; ≫|much greater than
∞|infinity; √|square root; ∛|cube root; ∜|fourth root; ∑|sum summation; ∏|product; ∫|integral; ∬|double integral; ∮|contour integral
∂|partial derivative; ∇|nabla gradient; ∆|increment delta; ′|prime; ″|double prime; ‴|triple prime
∈|element of; ∉|not an element of; ∋|contains; ⊂|subset; ⊃|superset; ⊆|subset or equal; ⊇|superset or equal; ∪|union; ∩|intersection; ∅|empty set
∀|for all; ∃|there exists; ∄|there does not exist; ¬|not; ∧|and logical; ∨|or logical; ⊕|circled plus xor; ⊗|circled times
∴|therefore; ∵|because; ⊥|perpendicular; ∥|parallel; ∠|angle; △|triangle; ⊙|circled dot
½|one half fraction; ⅓|one third; ⅔|two thirds; ¼|one quarter; ¾|three quarters; ⅕|one fifth; ⅛|one eighth
ℕ|natural numbers; ℤ|integers; ℚ|rationals; ℝ|real numbers; ℂ|complex numbers; ℙ|primes; ℓ|script l litre
⌊|floor left; ⌋|floor right; ⌈|ceiling left; ⌉|ceiling right; ‖|double vertical bar norm; ∣|divides
`),
  },
  {
    id: "science", label: "Science",
    items: list(`
°|degree; ℃|degrees celsius; ℉|degrees fahrenheit; K|kelvin; µ|micro; Å|angstrom; Ω|ohm; ‰|per mille; ‱|per ten thousand; %|percent
→|arrow right reaction; ←|arrow left; ↔|arrow both; ⇌|equilibrium reversible; ⇄|arrows right left; ⇒|implies; ⇔|if and only if
↑|arrow up increase; ↓|arrow down decrease; ⟶|long arrow; ↦|maps to
ℏ|h bar planck reduced; ℎ|planck constant; ℇ|euler constant; ℯ|script e; ℮|estimated sign
±|plus minus; ∓|minus plus; ≈|approximately; ∼|tilde similar; ≅|congruent
⁰|superscript zero; ¹|superscript one; ²|superscript two squared; ³|superscript three cubed; ⁴|superscript four; ⁺|superscript plus; ⁻|superscript minus
₀|subscript zero; ₁|subscript one; ₂|subscript two; ₃|subscript three; ₄|subscript four; ₊|subscript plus; ₋|subscript minus
ℵ|aleph; ℶ|beth; ⚛|atom; ☢|radioactive; ☣|biohazard; ⚗|alembic chemistry; ⚡|high voltage
♀|female; ♂|male; ⚥|male and female; ☉|sun; ☽|moon; ♁|earth; ☿|mercury; ♃|jupiter
`),
  },
  {
    id: "currency", label: "Currency",
    items: list(`
$|dollar; €|euro; £|pound sterling; ¥|yen yuan; ₹|indian rupee; ₨|rupee; ¢|cent; ₩|korean won; ₽|russian ruble; ₺|turkish lira
₿|bitcoin; ₪|israeli shekel; ₫|vietnamese dong; ₱|philippine peso; ฿|thai baht; ₦|nigerian naira; ₴|ukrainian hryvnia; ₡|colon
₲|guarani; ₸|tenge; ₼|manat; ₾|lari; ₵|cedi; ₭|kip; ₮|tugrik; ₳|austral; ₢|cruzeiro; ₣|french franc; ₤|lira
৳|bangladeshi taka; ﷼|rial; ƒ|florin guilder; ¤|generic currency; ؋|afghani; ៛|riel
`),
  },
  {
    id: "arrows", label: "Arrows",
    items: list(`
→|arrow right; ←|arrow left; ↑|arrow up; ↓|arrow down; ↔|arrow left right; ↕|arrow up down
↗|arrow up right; ↘|arrow down right; ↙|arrow down left; ↖|arrow up left
⇒|double arrow right; ⇐|double arrow left; ⇑|double arrow up; ⇓|double arrow down; ⇔|double arrow both
↩|return arrow; ↪|arrow hook right; ↻|clockwise; ↺|anticlockwise; ⟳|clockwise gapped; ⟲|anticlockwise gapped
➜|heavy arrow right; ➔|arrow right; ⟵|long arrow left; ⟶|long arrow right; ⟷|long arrow both; ⤴|arrow curving up; ⤵|arrow curving down
▲|triangle up; ▼|triangle down; ◀|triangle left; ▶|triangle right; △|white triangle up; ▽|white triangle down
`),
  },
  {
    id: "special", label: "Special",
    items: list(`
©|copyright; ®|registered; ™|trademark; ℠|service mark; §|section; ¶|paragraph pilcrow; †|dagger; ‡|double dagger; •|bullet; ◦|white bullet
…|ellipsis; –|en dash; —|em dash; ‒|figure dash; ―|horizontal bar; ·|middle dot; ‣|triangular bullet; ⁃|hyphen bullet
‘|left single quote; ’|right single quote apostrophe; “|left double quote; ”|right double quote; ‚|low single quote; „|low double quote
«|left guillemet; »|right guillemet; ‹|single left guillemet; ›|single right guillemet
¿|inverted question mark; ¡|inverted exclamation; ‽|interrobang; ⁂|asterism; ※|reference mark; №|numero; ℅|care of
ª|feminine ordinal; º|masculine ordinal; ¦|broken bar; ¬|not sign; ¯|macron; ´|acute accent; ¨|diaeresis; ¸|cedilla; ˆ|circumflex; ˜|small tilde
✓|check mark; ✔|heavy check; ✗|ballot x; ✘|heavy ballot x; ☐|ballot box; ☑|ballot box checked; ☒|ballot box x
★|black star; ☆|white star; ♥|heart; ♡|white heart; ♦|diamond; ♠|spade; ♣|club; ♪|eighth note; ♫|beamed notes; ☺|smile; ☹|frown
‐|hyphen; ‑|non breaking hyphen; ␣|open box space; ⏎|return symbol; ⌘|command key; ⌥|option key; ⇧|shift key; ⌫|delete left
`),
  },
  {
    id: "greek", label: "Greek",
    items: list(`
α|alpha; β|beta; γ|gamma; δ|delta; ε|epsilon; ζ|zeta; η|eta; θ|theta; ι|iota; κ|kappa; λ|lambda; μ|mu; ν|nu; ξ|xi; ο|omicron
π|pi; ρ|rho; σ|sigma; ς|final sigma; τ|tau; υ|upsilon; φ|phi; χ|chi; ψ|psi; ω|omega; ϑ|theta symbol; ϕ|phi symbol; ϖ|pi symbol
Α|capital alpha; Β|capital beta; Γ|capital gamma; Δ|capital delta; Ε|capital epsilon; Ζ|capital zeta; Η|capital eta; Θ|capital theta
Ι|capital iota; Κ|capital kappa; Λ|capital lambda; Μ|capital mu; Ν|capital nu; Ξ|capital xi; Ο|capital omicron; Π|capital pi
Ρ|capital rho; Σ|capital sigma; Τ|capital tau; Υ|capital upsilon; Φ|capital phi; Χ|capital chi; Ψ|capital psi; Ω|capital omega
`),
  },
];

const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Every symbol once (a symbol that appears in two groups is shown once), with the group it is first in. */
export function allSymbols(): (Symbol1 & { group: string })[] {
  const seen = new Set<string>();
  const out: (Symbol1 & { group: string })[] = [];
  for (const g of SYMBOL_GROUPS) {
    for (const s of g.items) {
      if (seen.has(s.c)) continue;
      seen.add(s.c);
      out.push({ ...s, group: g.id });
    }
  }
  return out;
}

/** Symbols whose name contains every word typed, or that are the character typed. Names that start with the word come first. */
export function searchSymbols(query: string, limit = 80): Symbol1[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const typed = query.trim();
  const scored: { s: Symbol1; score: number; at: number }[] = [];
  allSymbols().forEach((s, at) => {
    const name = fold(s.n);
    if (s.c === typed) { scored.push({ s, score: -1, at }); return; }
    let score = 0;
    for (const w of words) {
      if (name.startsWith(w)) score += 0;
      else if (name.split(/\s+/).some((p) => p.startsWith(w))) score += 1;
      else if (name.includes(w)) score += 2;
      else return;
    }
    scored.push({ s, score, at });
  });
  return scored.sort((a, b) => a.score - b.score || a.at - b.at).slice(0, limit).map((x) => x.s);
}

export const RECENT_MAX = 24;

/** The recent list after using a symbol: it goes first, any earlier copy is dropped, and the list stays short. */
export function pushRecent(recent: string[], c: string, max = RECENT_MAX): string[] {
  return [c, ...recent.filter((x) => x !== c)].slice(0, max);
}

/** A recent list read from storage: only symbols that are in the picker, no repeats. */
export function cleanRecent(input: unknown, max = RECENT_MAX): string[] {
  if (!Array.isArray(input)) return [];
  const known = new Set(allSymbols().map((s) => s.c));
  const out: string[] = [];
  for (const x of input) if (typeof x === "string" && known.has(x) && !out.includes(x)) out.push(x);
  return out.slice(0, max);
}

/** The name of a symbol, for the hover text. */
export function nameOf(c: string): string {
  return allSymbols().find((s) => s.c === c)?.n ?? "";
}
