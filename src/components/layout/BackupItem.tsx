"use client";
import { useRef, useState } from "react";
import { Download } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { createBackup } from "@/lib/backup/createBackup";
import { downloadBlob, fetchImageForBackup } from "@/lib/backup/browser";
import { cn } from "@/lib/utils";

type State = { kind: "idle" } | { kind: "working"; text: string } | { kind: "done"; text: string; warn: boolean } | { kind: "failed"; text: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Download backup" in the profile menu: one zip with every note and picture, saved to this device. */
export function BackupItem({ nodes }: { nodes: WorkspaceNode[] }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const busy = useRef(false);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setState({ kind: "working", text: "Getting ready…" });
    try {
      const result = await createBackup({
        nodes,
        fetchImage: fetchImageForBackup,
        onProgress: (p) =>
          setState({
            kind: "working",
            text: p.stage === "pictures" ? (p.total ? `Collecting pictures… ${p.done} of ${p.total}` : "Packing notes…") : "Packing…",
          }),
      });
      downloadBlob(result.blob, result.fileName);
      const what = [plural(result.notes, "note"), result.pictures ? plural(result.pictures, "picture") : null].filter(Boolean).join(" and ");
      setState({
        kind: "done",
        warn: result.missing.length > 0,
        text: result.missing.length
          ? `Backup saved with ${what}. ${plural(result.missing.length, "picture")} could not be fetched (see “Missing pictures.txt” inside).`
          : `Backup saved: ${what}.`,
      });
    } catch (err) {
      setState({ kind: "failed", text: err instanceof Error && err.message ? err.message : "The backup could not be made." });
    } finally {
      busy.current = false;
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={run}
        disabled={state.kind === "working"}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-hover disabled:opacity-60 disabled:hover:bg-transparent"
      >
        <Download className="h-4 w-4" strokeWidth={1.75} />
        Download backup
      </button>
      {state.kind !== "idle" && (
        <p
          role="status"
          aria-live="polite"
          className={cn("px-2 pb-1.5 pt-0.5 text-xs", state.kind === "failed" || (state.kind === "done" && state.warn) ? "text-danger" : "text-muted")}
        >
          {state.text}
        </p>
      )}
    </div>
  );
}
