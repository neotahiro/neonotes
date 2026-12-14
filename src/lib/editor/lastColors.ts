/** The text colour and highlight colour you picked last, remembered on this device so the toolbar buttons can apply them in one click. */
export type ColorKind = "text" | "highlight";

const keyOf = (kind: ColorKind) => `noenotes-last-${kind}`;
const HEX = /^#[0-9a-f]{3,8}$/i;

type Listener = () => void;
const listeners = new Set<Listener>();

export function getLastColor(kind: ColorKind, storage: Pick<Storage, "getItem"> = localStorage): string | null {
  try {
    const v = storage.getItem(keyOf(kind));
    return v && HEX.test(v) ? v.toLowerCase() : null;
  } catch { return null; }
}

export function setLastColor(kind: ColorKind, value: string, storage: Pick<Storage, "setItem"> = localStorage): void {
  if (!HEX.test(value)) return;
  try { storage.setItem(keyOf(kind), value.toLowerCase()); } catch { /* not remembered */ }
  listeners.forEach((l) => l());
}

export function subscribeLastColor(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
