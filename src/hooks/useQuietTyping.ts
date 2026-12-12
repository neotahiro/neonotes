"use client";
import { useEffect } from "react";

/**
 * Quiet while typing: while you write, the bars around the page fade away (the page marks <html data-typing>, and the
 * CSS does the fading). They come back as soon as the mouse moves a little, you touch the screen, or you click.
 */
export function useQuietTyping(enabled: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    if (!enabled) {
      delete root.dataset.typing;
      return;
    }
    let anchor: { x: number; y: number } | null = null;
    let lastPointer: { x: number; y: number } | null = null;

    const wake = () => {
      delete root.dataset.typing;
      anchor = null;
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLElement | null;
      // Only writing counts: the note text or the title, not the find box or a comment box.
      if (!t || !(t.closest?.(".ProseMirror") || t.hasAttribute?.("data-note-title"))) return;
      if (root.dataset.typing) return;
      root.dataset.typing = "1";
      anchor = lastPointer; // the mouse can sit still on top of the page without waking the bars
    };
    const onMove = (e: PointerEvent) => {
      lastPointer = { x: e.clientX, y: e.clientY };
      if (!root.dataset.typing || e.pointerType === "touch") return;
      if (!anchor) { anchor = lastPointer; return; }
      if (Math.hypot(e.clientX - anchor.x, e.clientY - anchor.y) > 8) wake();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" || (e.key === "f" && (e.ctrlKey || e.metaKey))) wake(); };

    document.addEventListener("beforeinput", onInput, true);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerdown", wake, true);
    document.addEventListener("touchstart", wake, { capture: true, passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("beforeinput", onInput, true);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", wake, true);
      document.removeEventListener("touchstart", wake, true);
      document.removeEventListener("keydown", onKey);
      delete root.dataset.typing;
    };
  }, [enabled]);
}
