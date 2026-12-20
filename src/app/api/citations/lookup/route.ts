import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { json, sameOrigin } from "@/lib/drive/http";
import { runLookup } from "@/lib/citations/lookupServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Citation lookup: POST { query } with a DOI, web address, ISBN or title.
 * Only you can use it (same rules as the Drive routes), because it makes the server fetch things on your behalf.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  const jwt = await getToken({ req, secret: process.env.AUTH_SECRET, secureCookie: req.nextUrl.protocol === "https:" });
  const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  if (!jwt || !allowed || String(jwt.email ?? "").toLowerCase() !== allowed) return json({ error: "Unauthorized" }, 401);

  const text = await req.text();
  if (text.length > 5_000) return json({ error: "Too large" }, 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return json({ error: "Bad request" }, 400); }
  const query = (body as { query?: unknown } | null)?.query;
  if (typeof query !== "string") return json({ error: "Bad request" }, 400);
  return json(await runLookup(query));
}
