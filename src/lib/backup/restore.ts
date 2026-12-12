import { IMAGE_ID_RE, sniffImage, type ImageMime } from "../images/codec";

/** A note or folder as read from a backup, cleaned up so nothing odd can get into the library. */
export interface RestoredNode {
  oldId: string;
  /** The id that links between notes used in the old library. */
  linkId: string;
  kind: "folder" | "doc";
  name: string;
  parentOldId: string | null;
  favorite: boolean;
  pinned: boolean;
  order?: number;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface RestoredImage {
  id: string;
  mime: ImageMime;
  bytes: Uint8Array;
}

export interface ParsedBackup {
  nodes: RestoredNode[];
  images: RestoredImage[];
  /** Pictures named in the backup that were left out (missing, damaged, or not matching their id). */
  skippedImages: number;
  createdAt: string | null;
}

export class BackupError extends Error {}

const MAX_NODES = 20_000;
const MAX_CONTENT = 8_000_000;
const MAX_NAME = 300;
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const time = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback);

export async function sha256Id(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Checks the files from a zip and turns them into notes and pictures. Throws BackupError, in plain words, if it isn't a NeoNotes backup. */
export async function parseBackup(files: Map<string, Uint8Array>, now = Date.now()): Promise<ParsedBackup> {
  const jsonPath = [...files.keys()].filter((p) => p === "neonotes-backup.json" || p.endsWith("/neonotes-backup.json")).sort((a, b) => a.length - b.length)[0];
  if (!jsonPath) throw new BackupError("This zip has no neonotes-backup.json, so it isn’t a NeoNotes backup.");
  const base = jsonPath.slice(0, jsonPath.length - "neonotes-backup.json".length);

  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(files.get(jsonPath)));
  } catch {
    throw new BackupError("The backup’s data file is damaged.");
  }
  const obj = data as { app?: unknown; format?: unknown; createdAt?: unknown; nodes?: unknown; images?: unknown };
  if (!obj || obj.app !== "NeoNotes") throw new BackupError("This isn’t a NeoNotes backup.");
  if (obj.format !== 1) throw new BackupError("This backup was made by a different version of NeoNotes and can’t be read here.");
  if (!Array.isArray(obj.nodes)) throw new BackupError("The backup’s data file is damaged.");
  if (obj.nodes.length > MAX_NODES) throw new BackupError("This backup has too many notes to restore.");

  const seen = new Set<string>();
  const nodes: RestoredNode[] = [];
  for (const raw of obj.nodes as Record<string, unknown>[]) {
    if (!raw || typeof raw !== "object") continue;
    const id = str(raw.id, 200);
    if (!id || seen.has(id)) continue;
    const kind = raw.kind === "folder" ? "folder" : raw.kind === "doc" ? "doc" : null;
    if (!kind) continue;
    seen.add(id);
    const created = time(raw.createdAt, now);
    nodes.push({
      oldId: id,
      linkId: str(raw.linkId, 200) || id,
      kind,
      name: str(raw.name, MAX_NAME) || (kind === "doc" ? "Untitled" : "New folder"),
      parentOldId: typeof raw.parentId === "string" && raw.parentId ? raw.parentId : null,
      favorite: raw.favorite === true,
      pinned: raw.pinned === true,
      order: typeof raw.order === "number" && Number.isFinite(raw.order) ? raw.order : undefined,
      content: kind === "doc" ? str(raw.content, MAX_CONTENT) : "",
      createdAt: created,
      updatedAt: time(raw.updatedAt, created),
    });
  }

  const images: RestoredImage[] = [];
  let skippedImages = 0;
  const listed = Array.isArray(obj.images) ? (obj.images as Record<string, unknown>[]) : [];
  for (const entry of listed) {
    const id = str(entry?.id, 64);
    const file = str(entry?.file, 300);
    const bytes = file ? files.get(base + file) : undefined;
    const mime = bytes ? sniffImage(bytes) : null;
    if (!IMAGE_ID_RE.test(id) || !bytes || !mime || (await sha256Id(bytes)) !== id) { skippedImages++; continue; }
    images.push({ id, mime, bytes });
  }
  const missing = Array.isArray((obj as { missingImages?: unknown }).missingImages) ? ((obj as { missingImages: unknown[] }).missingImages.length) : 0;
  return { nodes, images, skippedImages: skippedImages + missing, createdAt: typeof obj.createdAt === "string" ? obj.createdAt : null };
}

/** A note or folder ready to add to the library. */
export interface PlannedNode {
  id: string;
  kind: "folder" | "doc";
  name: string;
  parentId: string | null;
  favorite: boolean;
  pinned?: boolean;
  order?: number;
  content: string;
  createdAt: number;
  updatedAt: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const restoreFolderName = (d: Date) => `Restored ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Turns a backup into nodes to add. Everything gets a new id and goes inside one new folder ("Restored <date>"), so
 * nothing already in the library is touched. Links between restored notes are pointed at the restored copies.
 */
export function planRestore(parsed: ParsedBackup, newId: () => string, now = new Date()): { nodes: PlannedNode[]; folderId: string; notes: number; folders: number } {
  const folderId = newId();
  const ids = new Map(parsed.nodes.map((n) => [n.oldId, newId()]));
  const links = new Map<string, string>();
  for (const n of parsed.nodes) if (n.kind === "doc") links.set(n.linkId, ids.get(n.oldId)!);
  for (const n of parsed.nodes) if (n.kind === "doc" && !links.has(n.oldId)) links.set(n.oldId, ids.get(n.oldId)!);

  const byOld = new Map(parsed.nodes.map((n) => [n.oldId, n]));
  // A folder whose parents loop back on themselves is put at the top of the restored folder.
  const looped = (start: RestoredNode): boolean => {
    const seen = new Set<string>();
    let cur: RestoredNode | undefined = start;
    while (cur) {
      if (seen.has(cur.oldId)) return true;
      seen.add(cur.oldId);
      cur = cur.parentOldId ? byOld.get(cur.parentOldId) : undefined;
    }
    return false;
  };

  const top: PlannedNode = {
    id: folderId, kind: "folder", name: restoreFolderName(now), parentId: null, favorite: false,
    content: "", createdAt: now.getTime(), updatedAt: now.getTime(),
  };
  const out: PlannedNode[] = [top];
  for (const n of parsed.nodes) {
    const parent = n.parentOldId && byOld.has(n.parentOldId) && n.parentOldId !== n.oldId && !looped(n) ? ids.get(n.parentOldId)! : folderId;
    out.push({
      id: ids.get(n.oldId)!,
      kind: n.kind,
      name: n.name,
      parentId: parent,
      favorite: n.favorite,
      ...(n.pinned ? { pinned: true } : {}),
      ...(n.order !== undefined ? { order: n.order } : {}),
      content: n.kind === "doc" ? remapLinks(n.content, links) : "",
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    });
  }
  return { nodes: out, folderId, notes: parsed.nodes.filter((n) => n.kind === "doc").length, folders: parsed.nodes.filter((n) => n.kind === "folder").length };
}

/** Points links between notes at the restored copies. A link to a note that isn't in the backup is left as it was. */
export function remapLinks(content: string, links: Map<string, string>): string {
  return content.replace(/data-note-link="([^"]*)"/g, (whole, id: string) => (links.has(id) ? `data-note-link="${links.get(id)}"` : whole));
}
