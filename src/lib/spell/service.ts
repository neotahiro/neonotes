import { createChecker, type Checker } from "./checker";
import { personalWords, withPersonalWords } from "../prefs/prefs";
import { getPrefs, startPrefsSync, subscribe as subscribePrefs, updatePrefs } from "../prefs/prefsStore";

/**
 * The one spell checker the app shares: it loads the word list once, remembers the on/off switch on this device and
 * keeps the personal dictionary in the synced settings (so it follows you between devices), then tells whoever is
 * listening when something changes.
 */
export const SPELL_KEY = "noenotes-spell";
export const VARIANT_KEY = "noenotes-spell-variant"; // per device
export type SpellVariant = "us" | "gb" | "both";
const US_URL = "/dict/en-us-2.txt";
const GB_URL = "/dict/en-gb-2.txt";
const RANK_URL = "/dict/en-rank-2.txt";

type Listener = () => void;
const listeners = new Set<Listener>();
let checker: Checker | null = null;
let loading: Promise<void> | null = null;
let loaded: SpellVariant | null = null; // the spelling the current checker was built for
let personal: string[] | null = null;

const notify = () => listeners.forEach((l) => l());

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Turns the text of the "My words" box into a clean, sorted, de-duplicated list. */
export function parseWords(text: string): string[] {
  const seen = new Set<string>();
  for (const line of text.split(/[\n,;]+/)) {
    const w = line.trim().replace(/’/g, "'");
    if (w && w.length <= 60 && !/\s/.test(w)) seen.add(w);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

export function isEnabled(): boolean {
  try { return localStorage.getItem(SPELL_KEY) !== "0"; } catch { return true; }
}

export function setEnabled(on: boolean): void {
  try { localStorage.setItem(SPELL_KEY, on ? "1" : "0"); } catch { /* private mode: it just won't be remembered */ }
  notify();
}

let personalFor: unknown = null;
let personalList: string[] = [];

/** Your own words, from the synced settings. The same array is returned until the settings change. */
export function getPersonal(): string[] {
  const p = getPrefs();
  if (personalFor !== p) { personalFor = p; personalList = personalWords(p); }
  return personalList;
}

export function setPersonal(words: string[]): void {
  updatePrefs((p) => withPersonalWords(p, parseWords(words.join("\n")), Date.now()));
}

// When the words change (typed here, or arriving from another device) the checker learns them and listeners refresh.
let watching = false;
function watchWords() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  startPrefsSync();
  subscribePrefs(() => { checker?.setPersonal(getPersonal()); notify(); });
}

export function addWord(word: string): void {
  setPersonal([...getPersonal(), word]);
}

export function ignoreWord(word: string): void {
  checker?.ignore(word);
  notify();
}

export function getChecker(): Checker | null {
  return checker;
}

export function getVariant(): SpellVariant {
  try {
    const v = localStorage.getItem(VARIANT_KEY);
    return v === "gb" || v === "both" ? v : "us";
  } catch { return "us"; }
}

export function setVariant(variant: SpellVariant): void {
  try { localStorage.setItem(VARIANT_KEY, variant); } catch { return; }
  loading = null;
  notify();
  void loadChecker();
}

const fetchText = (url: string) => fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));

/** Downloads the word lists the first time they are needed. Safe to call again and again. */
export function loadChecker(): Promise<void> {
  watchWords();
  const variant = getVariant();
  if (checker && loaded === variant) return Promise.resolve();
  if (loading) return loading;
  const lists = variant === "both" ? [US_URL, GB_URL] : [variant === "gb" ? GB_URL : US_URL];
  const request: Promise<void> = Promise.all([RANK_URL, ...lists].map(fetchText))
    .then(([rank, ...words]) => {
      if (loading !== request) return; // the spelling was switched again meanwhile
      const c = createChecker(words.join("\n"), rank);
      c.setPersonal(getPersonal());
      checker = c;
      loaded = variant;
      loading = null;
      notify();
    })
    .catch(() => { if (loading === request) loading = null; }); // offline and not cached yet: try again next time
  loading = request;
  return request;
}
