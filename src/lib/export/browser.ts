"use client";
import { downloadBlob, fetchImageForBackup } from "../backup/browser";
import { exportFileName, standalonePage, textExport, type ExportFormat } from "./exportNote";

/**
 * Opens the device's print dialog with only the note on the page, so "Save as PDF" gives just the note.
 * The note is put into a hidden block of this page (shown only when printing; see "#print-root" in globals.css).
 * A hidden frame would also work in some browsers, but the app's security rules and Android's browser both get in its way.
 */
async function printPage(html: string): Promise<void> {
  document.getElementById("print-root")?.remove();
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? "";
  const root = document.createElement("div");
  root.id = "print-root";
  root.innerHTML = body;
  document.body.appendChild(root);
  // Wait for the pictures, or the page would print with empty boxes.
  await Promise.all([...root.querySelectorAll("img")].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
  window.addEventListener("afterprint", () => root.remove(), { once: true });
  window.print();
}

/** Exports one note. Returns a short message when something needs the person's attention, otherwise null. */
export async function exportNote(format: ExportFormat, note: { name: string; content: string }): Promise<string | null> {
  if (format === "md" || format === "txt") {
    const type = format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8";
    downloadBlob(new Blob(["﻿", textExport(note, format)], { type }), exportFileName(note.name, format));
    return null;
  }
  const { html, missing } = await standalonePage(note, fetchImageForBackup);
  if (format === "html") downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), exportFileName(note.name, "html"));
  else await printPage(html);
  return missing ? `${missing} picture${missing === 1 ? "" : "s"} couldn’t be loaded and may be missing.` : null;
}
