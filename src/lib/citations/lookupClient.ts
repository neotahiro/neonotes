import { call, SyncError } from "../sync/remote";
import type { LookupResponse } from "./lookupServer";

/** Asks the server to look something up. Never throws: a problem comes back as { ok: false, error }. */
export async function lookupSource(query: string): Promise<LookupResponse> {
  try {
    return await call<LookupResponse>("/api/citations/lookup", { method: "POST", body: JSON.stringify({ query }) });
  } catch (err) {
    if (err instanceof SyncError) {
      if (err.kind === "offline") return { ok: false, error: "You are offline. Fill the form in by hand, or try again when you are online." };
      if (err.kind === "reauth") return { ok: false, error: "Please sign in again, then try again." };
    }
    return { ok: false, error: "The lookup didn’t work. Try again, or fill the form in by hand." };
  }
}
