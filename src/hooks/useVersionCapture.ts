"use client";
import { useEffect, useRef } from "react";
import { getHistory } from "@/lib/history/store";

const WAIT = 10 * 60 * 1000;

/**
 * Saves versions of the note being edited: once when it is opened, then at most every 10 minutes while you write
 * (the latest text at that moment), and when you leave the note or the app.
 */
export function useVersionCapture(noteId: string | undefined, openedWith: string) {
  const state = useRef<{ pending: string | null; timer: ReturnType<typeof setTimeout> | undefined }>({ pending: null, timer: undefined });

  useEffect(() => {
    if (!noteId) return;
    const s = state.current;
    const flush = () => {
      if (s.timer !== undefined) { clearTimeout(s.timer); s.timer = undefined; }
      if (s.pending !== null) { void getHistory().capture(noteId, s.pending, "auto"); s.pending = null; }
    };
    void getHistory().capture(noteId, openedWith, "opened");
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
    // Only when the note changes: `openedWith` is the text at the moment of opening.
  }, [noteId]);

  return useRef({
    /** Tell the hook the note's text changed. */
    changed(content: string) {
      const s = state.current;
      s.pending = content;
      if (s.timer === undefined && noteId) {
        s.timer = setTimeout(() => {
          s.timer = undefined;
          if (s.pending !== null) { void getHistory().capture(noteId, s.pending, "auto"); s.pending = null; }
        }, WAIT);
      }
    },
  }).current;
}
