"use client";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { collectComments, deleteComment, updateComment, type CommentInfo } from "@/lib/editor/annotations";
import { MAX_COMMENT_LENGTH, MAX_REPLIES } from "@/lib/editor/replies";
import { cn, uid } from "@/lib/utils";

const small = "h-7 rounded-md px-2 text-xs text-muted transition-colors hover:bg-hover hover:text-ink";

function shorten(text: string, max = 90): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const shortDate = (t: number) => (t ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

function Card({ editor, comment, active, onActive, onJumped }: { editor: Editor; comment: CommentInfo; active: boolean; onActive: (id: string) => void; onJumped?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");
  const [draft, setDraft] = useState(comment.text);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  // Clicking a comment takes you to its words in the text and selects them.
  const jump = () => {
    onActive(comment.id);
    // Select the words (this also opens a folded section that hides them), then bring them to the middle of the screen.
    editor.chain().focus(null, { scrollIntoView: false }).setTextSelection({ from: comment.from, to: comment.to }).run();
    const { node } = editor.view.domAtPos(comment.from);
    const el = node instanceof HTMLElement ? node : node.parentElement;
    const target = el?.closest("[data-comment-id]") ?? el;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
    onJumped?.();
  };
  const date = shortDate(comment.created);
  const postReply = () => {
    const text = reply.trim();
    if (!text || comment.replies.length >= MAX_REPLIES) return;
    updateComment(editor, comment.id, { replies: [...comment.replies, { id: `r${uid()}`, text, created: Date.now() }] });
    setReply("");
    setReplying(false);
  };
  const removeReply = (id: string) => updateComment(editor, comment.id, { replies: comment.replies.filter((r) => r.id !== id) });
  // Anything that is not a button or a text box counts as a click on the comment itself.
  const onCardClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, textarea, input, a")) return;
    jump();
  };

  return (
    <div ref={ref} onClick={onCardClick} className={cn("cursor-pointer rounded-lg border p-2.5", active ? "border-accent" : "border-line", comment.resolved && "opacity-70")}>
      <button type="button" onClick={jump} className="mb-1.5 block w-full border-l-2 border-comment-edge pl-2 text-left text-xs text-muted hover:text-ink">
        {shorten(comment.quote)}
      </button>
      {editing ? (
        <div className="space-y-1.5">
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            rows={3}
            aria-label="Comment text"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.altKey || e.ctrlKey || e.metaKey) && draft.trim()) {
                e.preventDefault();
                updateComment(editor, comment.id, { text: draft.trim() });
                setEditing(false);
              }
            }}
            className="w-full resize-y rounded-md border border-line-strong bg-paper px-2 py-1.5 text-sm outline-none focus-visible:border-accent"
          />
          <div className="flex justify-end gap-1">
            <button type="button" className={small} onClick={() => { setDraft(comment.text); setEditing(false); }}>Cancel</button>
            <button
              type="button"
              disabled={!draft.trim()}
              className="h-7 rounded-md bg-accent px-2.5 text-xs font-medium text-paper disabled:opacity-40"
              onClick={() => { updateComment(editor, comment.id, { text: draft.trim() }); setEditing(false); }}
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap break-words text-sm">{comment.text}</p>
      )}
      {comment.replies.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-l border-line pl-2.5" aria-label="Replies">
          {comment.replies.map((r) => (
            <li key={r.id} className="group">
              <p className="whitespace-pre-wrap break-words text-sm">{r.text}</p>
              <p className="flex items-center gap-2 text-xs text-muted">
                <span>{shortDate(r.created)}</span>
                <button type="button" className="rounded px-1 opacity-60 hover:text-danger hover:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100" onClick={() => removeReply(r.id)} aria-label="Delete this reply">
                  Delete
                </button>
              </p>
            </li>
          ))}
        </ul>
      )}
      {replying && !editing && (
        <div className="mt-2 space-y-1.5">
          <textarea
            autoFocus
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            rows={2}
            placeholder="Write a reply (Alt + Enter to post)"
            aria-label="Reply"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.altKey || e.ctrlKey || e.metaKey) && reply.trim()) { e.preventDefault(); postReply(); }
              else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setReply(""); setReplying(false); }
            }}
            className="w-full resize-y rounded-md border border-line-strong bg-paper px-2 py-1.5 text-sm outline-none focus-visible:border-accent"
          />
          <div className="flex justify-end gap-1">
            <button type="button" className={small} onClick={() => { setReply(""); setReplying(false); }}>Cancel</button>
            <button type="button" disabled={!reply.trim()} title="Alt + Enter" className="h-7 rounded-md bg-accent px-2.5 text-xs font-medium text-paper disabled:opacity-40" onClick={postReply}>Reply</button>
          </div>
        </div>
      )}
      {!editing && (
        <div className="mt-1.5 flex items-center justify-between">
          <span className="text-xs text-muted">{date}</span>
          <div className="flex gap-0.5">
            {!replying && comment.replies.length < MAX_REPLIES && <button type="button" className={small} onClick={() => setReplying(true)}>Reply</button>}
            <button type="button" className={small} onClick={() => updateComment(editor, comment.id, { resolved: !comment.resolved })}>
              {comment.resolved ? "Reopen" : "Resolve"}
            </button>
            <button type="button" className={small} onClick={() => { setDraft(comment.text); setEditing(true); }}>Edit</button>
            <button type="button" className={cn(small, "hover:text-danger")} onClick={() => deleteComment(editor, comment.id)}>Delete</button>
          </div>
        </div>
      )}
    </div>
  );
}

interface CommentsPanelProps {
  editor: Editor;
  activeId: string | null;
  onActive: (id: string | null) => void;
  /** Called after jumping to a comment's words (on a phone this closes the side sheet so the text is visible). */
  onJumped?: () => void;
}

/** Add a comment to the selected text, and see every comment in the note. */
export function CommentsPanel({ editor, activeId, onActive, onJumped }: CommentsPanelProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return { comments: [] as CommentInfo[], from: 0, to: 0, quote: "" };
      const { from, to, empty } = e.state.selection;
      return {
        comments: collectComments(e.state.doc),
        from,
        to,
        quote: empty ? "" : e.state.doc.textBetween(from, to, " ", " "),
      };
    },
  });
  const { comments, to, quote } = state ?? { comments: [], to: 0, quote: "" };
  const [draft, setDraft] = useState("");
  const [showResolved, setShowResolved] = useState(false);

  // When the panel opens with words already selected, the cursor goes straight into the comment box.
  // Only on opening: selecting words later, with the panel already open, must not pull the cursor out of the text.
  const newCommentBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    newCommentBox.current?.focus({ preventScroll: true });
  }, []);

  const open = comments.filter((c) => !c.resolved);
  const resolved = comments.filter((c) => c.resolved);

  const add = () => {
    const text = draft.trim();
    if (!text || !quote) return;
    const id = `c${uid()}`;
    editor.chain().focus().setMark("comment", { id, text, created: Date.now(), resolved: false }).setTextSelection(to).run();
    setDraft("");
    onActive(id);
  };

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-medium">Comments</h2>
        <p className="text-xs text-muted">Private notes to yourself, attached to words in the text.</p>
      </div>

      {quote ? (
        <div className="space-y-1.5 rounded-lg bg-hover p-2.5">
          <p className="border-l-2 border-comment-edge pl-2 text-xs text-muted">{shorten(quote)}</p>
          <textarea
            ref={newCommentBox}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            rows={2}
            placeholder="Write a comment (Alt + Enter to add)"
            aria-label="New comment"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.altKey || e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                add();
              }
            }}
            className="w-full resize-y rounded-md border border-line-strong bg-paper px-2 py-1.5 text-sm outline-none focus-visible:border-accent"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!draft.trim()}
              onClick={add}
              title="Alt + Enter"
              className="h-8 rounded-md bg-accent px-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Comment
            </button>
          </div>
        </div>
      ) : (
        <p className="rounded-lg bg-hover px-2.5 py-2 text-xs text-muted">Select some words in the text, then write your comment here.</p>
      )}

      {open.length > 0 && (
        <div className="space-y-2">
          {open.map((c) => <Card key={c.id} editor={editor} comment={c} active={c.id === activeId} onActive={onActive} onJumped={onJumped} />)}
        </div>
      )}
      {comments.length === 0 && <p className="text-xs text-muted">No comments in this note yet.</p>}

      {resolved.length > 0 && (
        <div className="space-y-2">
          <button type="button" className={small} onClick={() => setShowResolved((v) => !v)} aria-expanded={showResolved}>
            {showResolved ? "Hide" : "Show"} resolved ({resolved.length})
          </button>
          {showResolved && resolved.map((c) => <Card key={c.id} editor={editor} comment={c} active={c.id === activeId} onActive={onActive} onJumped={onJumped} />)}
        </div>
      )}
    </div>
  );
}
