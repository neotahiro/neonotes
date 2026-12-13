import { createChecker, type Checker } from "./checker";

/**
 * The one spell checker the app shares: it loads the word list once, remembers the on/off switch and keeps the
 * personal dictionary on this device (localStorage), then tells whoever is listening when something changes.
 */
export const SPELL_KEY = "noenotes-spell";
export const DICT_KEY = "noenotes-dictionary";
export const DICT_URL = "/dict/en-us-1.txt";

type Listener = () => void;
const listeners = new Set<Listener>();
let checker: Checker | null = null;
let loading: Promise<void> | null = null;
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

export function getPersonal(): string[] {
  if (personal) return personal;
  try {
    const raw = localStorage.getItem(DICT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    personal = Array.isArray(list) ? parseWords(list.filter((x) => typeof x === "string").join("\n")) : [];
  } catch { personal = []; }
  return personal;
}

export function setPersonal(words: string[]): void {
  personal = parseWords(words.join("\n"));
  try { localStorage.setItem(DICT_KEY, JSON.stringify(personal)); } catch { /* not remembered */ }
  checker?.setPersonal(personal);
  notify();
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

/** Downloads the word list the first time it is needed. Safe to call again and again. */
export function loadChecker(): Promise<void> {
  if (checker) return Promise.resolve();
  loading ??= fetch(DICT_URL)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((text) => {
      const c = createChecker(text);
      c.setPersonal(getPersonal());
      checker = c;
      notify();
    })
    .catch(() => { loading = null; }); // offline and not cached yet: try again next time
  return loading;
}
