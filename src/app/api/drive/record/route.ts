import { NextRequest } from "next/server";
import { readRecord, writeRecord } from "@/lib/drive/drive";
import { json, withDrive } from "@/lib/drive/http";
import { sanitizeRecord } from "@/lib/stats/record";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1_000_000;

/** The shared writing record: /api/drive/record returns { content } (null when nothing is saved yet). */
export function GET(req: NextRequest) {
  return withDrive(req, false, async ({ token, rootId }) => json({ content: await readRecord(token, rootId) }));
}

/** Saves the record. The body is cleaned up before it is stored, so only the expected shape ever reaches Drive. */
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
    await writeRecord(token, rootId, JSON.stringify(sanitizeRecord(parsed)));
    return json({ ok: true });
  });
}
