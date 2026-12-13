"use client";
import { noteHtml } from "../backup/layout";
import { downloadBlob, fetchImageForBackup } from "../backup/browser";
import { noteToDocx, pictureIds, type DocxImage } from "./docx";
import { sniffImage } from "../images/codec";
import { exportFileName, standalonePage, textExport, type ExportFormat } from "./exportNote";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Opens the device's print dialog with only the note on the page, so "Save as PDF" gives just the note.
 * The note is put into a hidden block of this page (shown only when printing; see "#print-root" in globals.css).
 * Every wait here is capped, because browsers only allow printing shortly after a tap or click.
 */
async function printNote(note: { name: string; content: string }): Promise<string | null> {
  document.getElementById("print-root")?.remove();
  // Pictures are embedded when that is quick; otherwise the page keeps their normal addresses.
  const page = await Promise.race([standalonePage(note, fetchImageForBackup), wait(2500).then(() => null)]);
  const html = page?.html ?? noteHtml(note, (body) => body);
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? "";
  const root = document.createElement("div");
  root.id = "print-root";
  root.innerHTML = body;
  document.body.appendChild(root);
  const pending = [...root.querySelectorAll("img")].filter((img) => !img.complete);
  if (pending.length) {
    await Promise.race([Promise.all(pending.map((img) => new Promise((r) => { img.onload = img.onerror = r; }))), wait(1500)]);
  }
  window.addEventListener("afterprint", () => root.remove(), { once: true });
  try {
    window.print();
  } catch {
    root.remove();
    return "This browser wouldn’t open the print window. Export as a web page instead, then print that.";
  }
  return page && page.missing ? `${page.missing} picture${page.missing === 1 ? "" : "s"} couldn’t be loaded and may be missing.` : null;
}

/** A picture in a form Word accepts: PNG and JPEG are used as they are, anything else (WebP, GIF) is redrawn as a PNG. */
async function wordPicture(bytes: Uint8Array): Promise<DocxImage | null> {
  const mime = sniffImage(bytes);
  if (!mime) return null;
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const bitmap = await createImageBitmap(blob);
  try {
    if (mime === "image/png" || mime === "image/jpeg") {
      return { bytes, ext: mime === "image/png" ? "png" : "jpeg", width: bitmap.width, height: bitmap.height };
    }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff"; // transparent areas become white, as they would on paper
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    return png ? { bytes: new Uint8Array(await png.arrayBuffer()), ext: "png", width: bitmap.width, height: bitmap.height } : null;
  } finally {
    bitmap.close();
  }
}

async function exportWord(note: { name: string; content: string }): Promise<string | null> {
  const images = new Map<string, DocxImage>();
  for (const id of pictureIds(note.content)) {
    const found = await fetchImageForBackup(id).catch(() => null);
    const pic = found ? await wordPicture(found.bytes).catch(() => null) : null;
    if (pic) images.set(id, pic);
  }
  const { blob, missingImages } = noteToDocx(note, images);
  downloadBlob(blob, exportFileName(note.name, "docx"));
  return missingImages ? `${missingImages} picture${missingImages === 1 ? "" : "s"} couldn’t be loaded and were left out.` : null;
}

/** Exports one note. Returns a short message when something needs the person's attention, otherwise null. */
export async function exportNote(format: ExportFormat, note: { name: string; content: string }): Promise<string | null> {
  if (format === "md" || format === "txt") {
    const type = format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8";
    downloadBlob(new Blob(["﻿", textExport(note, format)], { type }), exportFileName(note.name, format));
    return null;
  }
  if (format === "docx") return exportWord(note);
  if (format === "pdf") return printNote(note);
  const { html, missing } = await standalonePage(note, fetchImageForBackup);
  downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), exportFileName(note.name, "html"));
  return missing ? `${missing} picture${missing === 1 ? "" : "s"} couldn’t be loaded and may be missing.` : null;
}
