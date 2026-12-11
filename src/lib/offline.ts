/** Must match PAGES in public/sw.js. */
export const PAGES_CACHE = "neonotes-pages-v1";
/** Must match IMAGES in public/sw.js. */
export const IMAGES_CACHE = "neonotes-images-v1";

/** Removes the saved copy of the main page and the saved pictures. Called when you sign out, so nothing of your account stays behind. */
export function clearOfflinePages(): void {
  try {
    if (typeof caches !== "undefined") {
      void caches.delete(PAGES_CACHE);
      void caches.delete(IMAGES_CACHE); // pictures are private too
    }
  } catch {
    /* nothing to clear */
  }
}
