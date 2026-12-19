import { NextRequest } from "next/server";
import { readCitations, writeCitations } from "@/lib/drive/drive";
import { json, withDrive } from "@/lib/drive/http";
import { sanitizeLibrary } from "@/lib/citations/source";

export const dynamic = "force-dynamic";

// Plenty for thousands of sources, and under the host's request size limit.
const MAX_BYTES = 3_000_000;

/** Your library of sources: /api/drive/citations returns { content } (null when none are saved yet). */
export function GET(req: NextRequest) {
  return withDrive(req, false, async ({ token, rootId }) => json({ content: await readCitations(token, rootId) }));
}

/** Saves the library. The body is cleaned up before it is stored, so only the expected shape ever reaches Drive. */
export function PUT(req: NextRequest) {
  return withDrive(req, true, async ({ token, rootId }) => {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "Too large" }, 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return json({ error: "Bad request" }, 400); }
    const content = (body as { content?: unknown } | null)?.content;
    if (typeof content !== "string") return json({ error: "Bad request" }, 400);
    let parsed: unknown;
    try { parsed = JSON.parse(content); } catch { return json({ error: "Bad request" }, 400); }
    await writeCitations(token, rootId, JSON.stringify(sanitizeLibrary(parsed)));
    return json({ ok: true });
  });
}
