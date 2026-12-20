import { NextRequest, NextResponse } from "next/server";
import type { CreateBody, UpdateBody } from "@/lib/types";
import { DriveAuthError, getDriveAccess } from "./access";
import { BadRequestError, ConflictError, DriveError, NotAllowedError, ensureRootFolder } from "./drive";

const noStore = { "Cache-Control": "no-store" };
const MAX_CONTENT = 3_000_000; // characters; Vercel rejects request bodies over ~4.5 MB

/** Drive ids and our local ids are letters, digits, "-" and "_". */
export const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}

export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Common wrapper: same-origin check for writes, Drive access token, root folder, and tidy errors. */
export async function withDrive(
  req: NextRequest,
  mutating: boolean,
  handler: (ctx: { token: string; rootId: string }) => Promise<Response>,
): Promise<Response> {
  if (mutating && !sameOrigin(req)) return json({ error: "Forbidden" }, 403);
  try {
    const token = await getDriveAccess(req);
    const rootId = await ensureRootFolder(token);
    return await handler({ token, rootId });
  } catch (err) {
    if (err instanceof DriveAuthError) return json({ reason: err.reason }, 401);
    if (err instanceof ConflictError) return json({ conflict: true }, 409);
    if (err instanceof NotAllowedError) return json({ error: err.message }, 403);
    if (err instanceof BadRequestError) return json({ error: err.message }, 400);
    if (err instanceof DriveError && err.status === 404) return json({ error: "Not found" }, 404);
    console.error("Drive route failed:", err);
    return json({ error: "Drive request failed" }, 502);
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const cleanName = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 255) || "Untitled" : null);
const parentOk = (v: unknown): v is string | null => v === null || (typeof v === "string" && ID_RE.test(v));

export function parseCreate(b: unknown): CreateBody | null {
  if (!isRecord(b)) return null;
  const name = cleanName(b.name);
  const content = typeof b.content === "string" ? b.content : "";
  if (
    typeof b.localId !== "string" || !ID_RE.test(b.localId) ||
    (b.kind !== "doc" && b.kind !== "folder") ||
    name === null ||
    typeof b.favorite !== "boolean" ||
    (b.pinned !== undefined && typeof b.pinned !== "boolean") ||
    (b.order !== undefined && !validOrder(b.order)) ||
    typeof b.createdAt !== "number" || !Number.isFinite(b.createdAt) ||
    !parentOk(b.parentDriveId ?? null) ||
    content.length > MAX_CONTENT ||
    (b.writer !== undefined && !(typeof b.writer === "string" && ID_RE.test(b.writer)))
  ) {
    return null;
  }
  return {
    localId: b.localId, kind: b.kind, name, favorite: b.favorite, pinned: b.pinned === true, ...(b.order !== undefined ? { order: b.order as number } : {}), createdAt: b.createdAt,
    parentDriveId: (b.parentDriveId ?? null) as string | null, content,
    writer: typeof b.writer === "string" ? b.writer : undefined,
  };
}

export function parseUpdate(b: unknown): UpdateBody | null {
  if (!isRecord(b)) return null;
  const out: UpdateBody = {};
  if (b.name !== undefined) {
    const name = cleanName(b.name);
    if (name === null) return null;
    out.name = name;
  }
  if (b.favorite !== undefined) {
    if (typeof b.favorite !== "boolean") return null;
    out.favorite = b.favorite;
  }
  if (b.pinned !== undefined) {
    if (typeof b.pinned !== "boolean") return null;
    out.pinned = b.pinned;
  }
  if (b.order !== undefined) {
    if (!validOrder(b.order)) return null;
    out.order = b.order as number;
  }
  if (b.parentDriveId !== undefined) {
    if (!parentOk(b.parentDriveId)) return null;
    out.parentDriveId = b.parentDriveId;
  }
  if (b.content !== undefined) {
    if (typeof b.content !== "string" || b.content.length > MAX_CONTENT) return null;
    out.content = b.content;
  }
  if (b.expectedModified !== undefined) {
    if (typeof b.expectedModified !== "string" || b.expectedModified.length > 40) return null;
    out.expectedModified = b.expectedModified;
  }
  if (b.writer !== undefined) {
    if (typeof b.writer !== "string" || !ID_RE.test(b.writer)) return null;
    out.writer = b.writer;
  }
  if (b.trashed !== undefined) {
    if (b.trashed !== true) return null;
    out.trashed = true;
  }
  return out;
}

const validOrder = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e15;

export type TrashAction = { action: "restore" | "delete"; id: string } | { action: "empty" };

export function parseTrashAction(b: unknown): TrashAction | null {
  if (!isRecord(b)) return null;
  if (b.action === "empty") return { action: "empty" };
  if ((b.action === "restore" || b.action === "delete") && typeof b.id === "string" && ID_RE.test(b.id)) {
    return { action: b.action, id: b.id };
  }
  return null;
}
