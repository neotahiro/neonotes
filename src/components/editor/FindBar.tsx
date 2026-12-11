"use client";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { clearFind, closeFind, findKey, replaceAll, replaceCurrent, setFind, stepFind } from "@/lib/editor/findExtension";
import { cn } from "@/lib/utils";

const field =
  "h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-2 text-sm outline-none placeholder:text-muted focus-visible:border-accent";
const iconButton = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent";
const textButton = "h-8 shrink-0 rounded-md px-2.5 text-xs font-medium transition-colors disabled:opacity-35";

interface FindBarProps {
  editor: Editor;
  onClose: () => void;
  /** Changes each time Find is asked for again (Ctrl+F), so the search box takes the cursor and selects its text. */
  focusSignal: number;
}

/** Find and replace for the open note. It sits above the writing, so the phone keyboard never covers it. */
export function FindBar({ editor, onClose, focusSignal }: FindBarProps) {
  // If words are selected when Find opens (on one line), they become the search.
  const [query, setQuery] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    if (empty) return "";
    const picked = editor.state.doc.textBetween(from, to, "\n", "\n");
    return picked.length <= 100 && !picked.includes("\n") ? picked.trim() : "";
  });
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const findBox = useRef<HTMLInputElement>(null);

  const info = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const s = e ? findKey.getState(e.state) : undefined;
      return { total: s?.matches.length ?? 0, current: s?.current ?? -1 };
    },
  }) ?? { total: 0, current: -1 };

  // The search runs again whenever the words or switches change.
  useEffect(() => {
    setMessage(null);
    setFind(editor, { query, matchCase, wholeWord });
  }, [editor, query, matchCase, wholeWord]);

  // Leaving the bar removes the highlights.
  useEffect(() => () => clearFind(editor), [editor]);

  // Opening, or asking for Find again, puts the cursor in the search box.
  useEffect(() => {
    findBox.current?.focus();
    findBox.current?.select();
  }, [focusSignal]);

  const close = (focus: boolean) => {
    closeFind(editor, focus);
    onClose();
  };

  const doReplace = () => {
    replaceCurrent(editor, replacement);
  };
  const doReplaceAll = () => {
    const n = replaceAll(editor, replacement);
    setMessage(n ? `Replaced ${n}` : null);
  };

  const hasMatches = info.total > 0;
  const status = message ?? (!query ? "" : hasMatches ? `${info.current + 1} of ${info.total}` : "No matches");
  const switchClass = (on: boolean) => cn(textButton, on ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-ink");

  return (
    <div role="search" aria-label="Find and replace" className="shrink-0 border-b border-line bg-sidebar px-3 py-2">
      <div className="mx-auto flex w-full max-w-[60rem] flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="flex min-w-[12rem] flex-1 items-center gap-1">
          <input
            ref={findBox}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); stepFind(editor, e.shiftKey ? -1 : 1); }
              else if (e.key === "Escape") { e.preventDefault(); close(true); }
            }}
            placeholder="Find in this note"
            aria-label="Find"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className={field}
          />
          <span role="status" aria-live="polite" className="w-[4.5rem] shrink-0 text-center text-xs tabular-nums text-muted">{status}</span>
          <button type="button" className={iconButton} disabled={!hasMatches} onClick={() => stepFind(editor, -1)} aria-label="Previous match" title="Previous match (Shift+Enter)">
            <ChevronUp className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button type="button" className={iconButton} disabled={!hasMatches} onClick={() => stepFind(editor, 1)} aria-label="Next match" title="Next match (Enter)">
            <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={switchClass(matchCase)} aria-pressed={matchCase} onClick={() => setMatchCase((v) => !v)} title="Match case">
            Aa
          </button>
          <button type="button" className={switchClass(wholeWord)} aria-pressed={wholeWord} onClick={() => setWholeWord((v) => !v)} title="Whole word">
            Whole word
          </button>
          <button type="button" className={iconButton} onClick={() => close(false)} aria-label="Close find" title="Close (Esc)">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
      <div className="mx-auto mt-1.5 flex w-full max-w-[60rem] flex-wrap items-center gap-x-2 gap-y-1.5">
        <input
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); doReplace(); }
            else if (e.key === "Escape") { e.preventDefault(); close(true); }
          }}
          placeholder="Replace with"
          aria-label="Replace with"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className={cn(field, "min-w-[12rem]")}
        />
        <div className="flex items-center gap-1">
          <button type="button" className={cn(textButton, "border border-line text-ink hover:bg-hover")} disabled={!hasMatches} onClick={doReplace}>
            Replace
          </button>
          <button type="button" className={cn(textButton, "bg-accent text-paper hover:opacity-90")} disabled={!hasMatches} onClick={doReplaceAll}>
            Replace all
          </button>
        </div>
      </div>
    </div>
  );
}
