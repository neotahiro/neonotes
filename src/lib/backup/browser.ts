"use client";
import { getImageService, imageUrl } from "../images/service";
import type { FetchedImage } from "./createBackup";

/** A picture for the backup: from this device if it is stored here, otherwise from Google Drive through the app. */
export async function fetchImageForBackup(id: string): Promise<FetchedImage | null> {
  const local = await getImageService().localFile(id).catch(() => null);
  if (local) return { bytes: new Uint8Array(await local.blob.arrayBuffer()) };
  try {
    const res = await fetch(imageUrl(id), { cache: "no-store" });
    if (!res.ok) return null;
    return { bytes: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    return null; // offline, or signed out
  }
}

/** Saves a file to the device, as if it were a download from a website. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
