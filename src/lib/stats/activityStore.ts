export const ACTIVITY_KEY = "noenotes-activity";

/** The per-device daily counts kept by the previous version, so nothing recorded so far is lost. Null when there are none. */
export function readLegacyDays(): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    if (!raw) return null;
    const days = (JSON.parse(raw) as { days?: Record<string, unknown> }).days;
    if (!days || typeof days !== "object") return null;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(days)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}
