"use client";
import { downloadBlob, fetchImageForBackup } from "../backup/browser";
import { exportFileName, standalonePage, textExport, type ExportFormat } from "./exportNote";

/** Opens the device's print dialog for a page, from a hidden frame, so "Save as PDF" gives just the note. */
function printPage(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    const cleanup = () => setTimeout(() => frame.remove(), 1000);
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) { cleanup(); return reject(new Error("no frame")); }
      const imgs = [...win.document.images];
      const loaded = Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
      void loaded.then(() => {
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        resolve();
      });
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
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
