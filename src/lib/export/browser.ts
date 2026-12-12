"use client";
import { noteHtml } from "../backup/layout";
import { downloadBlob, fetchImageForBackup } from "../backup/browser";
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

/** Exports one note. Returns a short message when something needs the person's attention, otherwise null. */
export async function exportNote(format: ExportFormat, note: { name: string; content: string }): Promise<string | null> {
  if (format === "md" || format === "txt") {
    const type = format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8";
    downloadBlob(new Blob(["﻿", textExport(note, format)], { type }), exportFileName(note.name, format));
    return null;
  }
  if (format === "pdf") return printNote(note);
  const { html, missing } = await standalonePage(note, fetchImageForBackup);
  downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), exportFileName(note.name, "html"));
  return missing ? `${missing} picture${missing === 1 ? "" : "s"} couldn’t be loaded and may be missing.` : null;
}
