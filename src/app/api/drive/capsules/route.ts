import { NextRequest } from "next/server";
import { readCapsules, writeCapsules } from "@/lib/drive/drive";
import { json, withDrive } from "@/lib/drive/http";
import { LIMITS, sanitizeCapsules } from "@/lib/capsule/capsule";

export const dynamic = "force-dynamic";

// A little above the total allowed text, but under the host's request size limit.
const MAX_BYTES = LIMITS.total + 300_000;

/** Your time capsules: /api/drive/capsules returns { content } (null when none are saved yet). */
export function GET(req: NextRequest) {
  return withDrive(req, false, async ({ token, rootId }) => json({ content: await readCapsules(token, rootId) }));
}

/** Saves the capsules. The body is cleaned up before it is stored, so only the expected shape ever reaches Drive. */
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
    await writeCapsules(token, rootId, JSON.stringify(sanitizeCapsules(parsed)));
    return json({ ok: true });
  });
}
