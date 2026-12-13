import { NextRequest } from "next/server";
import { readPrefs, writePrefs } from "@/lib/drive/drive";
import { json, withDrive } from "@/lib/drive/http";
import { sanitizePrefs } from "@/lib/prefs/prefs";

export const dynamic = "force-dynamic";

const MAX_BYTES = 400_000;

/** Your synced settings: /api/drive/prefs returns { content } (null when nothing is saved yet). */
export function GET(req: NextRequest) {
  return withDrive(req, false, async ({ token, rootId }) => json({ content: await readPrefs(token, rootId) }));
}

/** Saves the settings. The body is cleaned up before it is stored, so only the expected shape ever reaches Drive. */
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
    await writePrefs(token, rootId, JSON.stringify(sanitizePrefs(parsed)));
    return json({ ok: true });
  });
}
