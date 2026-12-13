import { safeName, imageIdsIn, noteHtml } from "../backup/layout";
import { sniffImage } from "../images/codec";
import { noteToText } from "./noteText";

export type ExportFormat = "md" | "txt" | "html" | "pdf" | "docx";

export const EXPORT_FORMATS: { id: ExportFormat; label: string }[] = [
  { id: "docx", label: "Word (.docx)" },
  { id: "pdf", label: "PDF (print)" },
  { id: "md", label: "Markdown (.md)" },
  { id: "txt", label: "Plain text (.txt)" },
  { id: "html", label: "Web page (.html)" },
];

/** The file name for an exported note, from its title. */
export function exportFileName(title: string, ext: string): string {
  return `${safeName(title)}.${ext}`;
}

/** Bytes to a base64 string, in pieces so big pictures don't overflow the call stack. */
export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/**
 * The note as one self-contained page, with its pictures inside the file. A picture that can't be fetched keeps its
 * normal address (so it still shows while you are signed in) and is counted in `missing`.
 */
export async function standalonePage(
  note: { name: string; content: string },
  fetchImage: (id: string) => Promise<{ bytes: Uint8Array } | null>,
): Promise<{ html: string; missing: number }> {
  const data = new Map<string, string>();
  let missing = 0;
  for (const id of imageIdsIn(note.content)) {
    const found = await fetchImage(id).catch(() => null);
    const mime = found ? sniffImage(found.bytes) : null;
    if (found && mime) data.set(id, `data:${mime};base64,${toBase64(found.bytes)}`);
    else missing++;
  }
  const html = noteHtml(note, (body) =>
    body.replace(/src="\/api\/drive\/image\?id=([a-f0-9]{32})"/g, (whole, id: string) => (data.has(id) ? `src="${data.get(id)}"` : whole)),
  );
  return { html, missing };
}

export const textExport = (note: { name: string; content: string }, format: "md" | "txt") =>
  noteToText(note, format === "md" ? "md" : "text");
