"use client";
import { useEffect, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { typewriterDelta } from "@/lib/editor/scrollAvoid";

/**
 * Typewriter scrolling: while you type or move with the keyboard, the page scrolls so the line you are on stays at one
 * height on the screen. Clicking or tapping to place the cursor doesn't move the page, and neither does selecting text.
 */
export function useTypewriter(
  editor: Editor | null,
  scroller: RefObject<HTMLElement | null>,
  /** How many pixels at the bottom are hidden under the toolbar (read when needed, so it can change freely). */
  covered: RefObject<number>,
  enabled: boolean,
) {
  useEffect(() => {
    if (!editor || !enabled) return;
    let pointerDown = false;
    let release = 0;
    let frame = 0;

    const run = () => {
      frame = 0;
      const box = scroller.current;
      if (!box || pointerDown || !editor.view.hasFocus()) return;
      const { selection } = editor.state;
      if (!selection.empty) return;
      let caret: { top: number; bottom: number };
      try {
        caret = editor.view.coordsAtPos(selection.head);
      } catch {
        return; // the position isn't on screen yet
      }
      const rect = box.getBoundingClientRect();
      const delta = typewriterDelta({ caretTop: caret.top, caretBottom: caret.bottom, boxTop: rect.top, boxHeight: rect.height, covered: covered.current ?? 0 });
      if (delta) box.scrollTop += delta;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };

    const down = () => { pointerDown = true; window.clearTimeout(release); };
    const up = () => {
      window.clearTimeout(release);
      // The selection settles just after the pointer lifts.
      release = window.setTimeout(() => { pointerDown = false; }, 250);
    };

    const dom = editor.view.dom;
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    editor.on("update", schedule);
    editor.on("selectionUpdate", schedule);
    return () => {
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      editor.off("update", schedule);
      editor.off("selectionUpdate", schedule);
      window.clearTimeout(release);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [editor, enabled, scroller, covered]);
}
