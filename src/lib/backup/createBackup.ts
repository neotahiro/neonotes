import { extensionFor, sniffImage, type ImageMime } from "../images/codec";
import { backupFolderName, imageIdsIn, noteHtml, notePaths, rewriteImageSources, type BackupNode } from "./layout";
import { createZip, type ZipEntry } from "./zip";

export interface FetchedImage {
  bytes: Uint8Array;
}

export interface BackupProgress {
  stage: "pictures" | "packing";
  done: number;
  total: number;
}

export interface BackupInput {
  nodes: BackupNode[];
  /** Gets one picture's bytes (from this device, or Google Drive). Null if it can't be had. */
  fetchImage: (id: string) => Promise<FetchedImage | null>;
  now?: Date;
  onProgress?: (progress: BackupProgress) => void;
}

export interface BackupResult {
  blob: Blob;
  fileName: string;
  notes: number;
  folders: number;
  pictures: number;
  /** Ids of pictures that could not be fetched. */
  missing: string[];
}

const POOL = 4;

/** Runs `task` over the items a few at a time. */
async function inPool<T>(items: T[], task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(POOL, items.length) }, worker));
}

const README = `NeoNotes backup

Notes/                  Your notes as web pages (.html), in the same folders as in the app.
                        Open them in any browser, or in a word processor such as Word.
Images/                 The pictures used in your notes.
neonotes-backup.json    Everything, exactly as the app keeps it (names, folders, tags, favourites,
                        pins, order). A future "Restore" feature would read this file.

Your notes are not changed by making a backup.
`;

/** Packs every note, folder and picture into one zip. A picture that can't be fetched is listed, not fatal. */
export async function createBackup({ nodes, fetchImage, now = new Date(), onProgress }: BackupInput): Promise<BackupResult> {
  const root = backupFolderName(now);
  const notes = nodes.filter((n) => n.kind !== "folder");
  const folders = nodes.filter((n) => n.kind === "folder");
  const paths = notePaths(nodes);

  // Pictures first, so the notes can point at the right file names.
  const ids = [...new Set(notes.flatMap((n) => imageIdsIn(n.content)))].sort();
  const files = new Map<string, { name: string; bytes: Uint8Array; mime: ImageMime }>();
  const missing: string[] = [];
  let done = 0;
  onProgress?.({ stage: "pictures", done, total: ids.length });
  await inPool(ids, async (id) => {
    let found: FetchedImage | null = null;
    try { found = await fetchImage(id); } catch { /* counted as missing below */ }
    const mime = found ? sniffImage(found.bytes) : null;
    if (found && mime) files.set(id, { name: `${id}.${extensionFor(mime)}`, bytes: found.bytes, mime });
    else missing.push(id);
    onProgress?.({ stage: "pictures", done: ++done, total: ids.length });
  });
  missing.sort();
  onProgress?.({ stage: "packing", done: 0, total: 1 });

  const entries: ZipEntry[] = [{ path: `${root}/README.txt`, data: README }];

  for (const note of notes) {
    const path = paths.get(note.id);
    if (!path) continue;
    const depth = path.split("/").length - 1;
    const html = noteHtml(note, (content) => rewriteImageSources(content, depth, (id) => files.get(id)?.name ?? null));
    entries.push({ path: `${root}/${path}`, data: html });
  }
  for (const [, file] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    entries.push({ path: `${root}/Images/${file.name}`, data: file.bytes });
  }

  const data = {
    app: "NeoNotes",
    format: 1,
    createdAt: now.toISOString(),
    nodes: nodes.map((n) => ({
      id: n.id,
      linkId: n.sync?.localId ?? n.id,
      kind: n.kind,
      name: n.name,
      parentId: n.parentId,
      favorite: Boolean(n.favorite),
      pinned: Boolean(n.pinned),
      order: n.order ?? null,
      content: n.content,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      path: paths.get(n.id) ?? null,
    })),
    images: [...files].map(([id, f]) => ({ id, file: `Images/${f.name}`, mime: f.mime })),
    missingImages: missing,
  };
  entries.push({ path: `${root}/neonotes-backup.json`, data: JSON.stringify(data, null, 2) });

  if (missing.length) {
    entries.push({
      path: `${root}/Missing pictures.txt`,
      data: `These pictures could not be fetched (you may have been offline, or they are no longer in Google Drive).\nTheir notes still name them, so a later backup can include them.\n\n${missing.join("\n")}\n`,
    });
  }

  const blob = createZip(entries, now);
  onProgress?.({ stage: "packing", done: 1, total: 1 });
  return { blob, fileName: `${root}.zip`, notes: notes.length, folders: folders.length, pictures: files.size, missing };
}
