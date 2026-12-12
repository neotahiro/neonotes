"use client";
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import type { WorkspaceNode } from "@/lib/types";
import { BackupError, parseBackup, planRestore, type ParsedBackup } from "@/lib/backup/restore";
import { readZip, ZipError, MAX_TOTAL_BYTES } from "@/lib/backup/zipRead";
import { getImageService } from "@/lib/images/service";
import { cn, uid } from "@/lib/utils";

type State =
  | { kind: "idle" }
  | { kind: "working"; text: string }
  | { kind: "ready"; parsed: ParsedBackup; fileName: string }
  | { kind: "done"; text: string }
  | { kind: "failed"; text: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function sizeOf(blob: Blob): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: 1200, height: 800 };
  }
}

/** "Restore from backup…" in the profile menu: pick a backup zip, see what is in it, and add it back as a new folder. */
export function RestoreItem({ onImport }: { onImport: (nodes: WorkspaceNode[]) => void }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);

  const chosen = async (file: File | undefined) => {
    if (!file || busy.current) return;
    busy.current = true;
    setState({ kind: "working", text: "Reading the backup…" });
    try {
      if (file.size > MAX_TOTAL_BYTES) throw new BackupError("This file is too big to be a NeoNotes backup.");
      const files = await readZip(new Uint8Array(await file.arrayBuffer()));
      const parsed = await parseBackup(files);
      if (!parsed.nodes.length) throw new BackupError("This backup has no notes in it.");
      setState({ kind: "ready", parsed, fileName: file.name });
    } catch (err) {
      setState({ kind: "failed", text: err instanceof BackupError || err instanceof ZipError ? err.message : "That file couldn’t be read as a backup." });
    } finally {
      busy.current = false;
      if (input.current) input.current.value = "";
    }
  };

  const restore = async (parsed: ParsedBackup) => {
    if (busy.current) return;
    busy.current = true;
    try {
      setState({ kind: "working", text: "Restoring…" });
      const service = getImageService();
      for (const image of parsed.images) {
        const blob = new Blob([image.bytes as BlobPart], { type: image.mime });
        const { width, height } = await sizeOf(blob);
        await service.restoreFile(image.id, blob, image.mime, width, height);
      }
      const plan = planRestore(parsed, uid);
      onImport(plan.nodes.map((n) => ({ ...n })) as WorkspaceNode[]);
      setState({
        kind: "done",
        text: `Restored ${plural(plan.notes, "note")}${plan.folders ? ` and ${plural(plan.folders, "folder")}` : ""} into the folder “${plan.nodes[0].name}”.`,
      });
    } catch {
      setState({ kind: "failed", text: "The restore didn’t finish. Nothing was changed in your notes; try again." });
    } finally {
      busy.current = false;
    }
  };

  return (
    <div>
      <input ref={input} type="file" accept=".zip,application/zip" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void chosen(e.target.files?.[0])} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={state.kind === "working"}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-hover disabled:opacity-60 disabled:hover:bg-transparent"
      >
        <Upload className="h-4 w-4" strokeWidth={1.75} />
        Restore from backup…
      </button>
      {state.kind === "ready" && (
        <div className="px-2 pb-1.5 pt-0.5 text-xs">
          <p role="status" className="text-muted">
            {state.fileName}: {plural(state.parsed.nodes.filter((n) => n.kind === "doc").length, "note")}
            {state.parsed.nodes.some((n) => n.kind === "folder") ? `, ${plural(state.parsed.nodes.filter((n) => n.kind === "folder").length, "folder")}` : ""}
            {state.parsed.images.length ? `, ${plural(state.parsed.images.length, "picture")}` : ""}. They will be added in a new folder. Nothing you have now is changed.
            {state.parsed.skippedImages ? ` ${plural(state.parsed.skippedImages, "picture")} in the backup can’t be restored.` : ""}
          </p>
          <div className="mt-1.5 flex gap-2">
            <button type="button" onClick={() => void restore(state.parsed)} className="h-7 rounded-md bg-accent px-3 font-medium text-paper transition-opacity hover:opacity-90">
              Restore
            </button>
            <button type="button" onClick={() => setState({ kind: "idle" })} className="h-7 rounded-md px-3 transition-colors hover:bg-hover">
              Cancel
            </button>
          </div>
        </div>
      )}
      {(state.kind === "working" || state.kind === "done" || state.kind === "failed") && (
        <p role="status" aria-live="polite" className={cn("px-2 pb-1.5 pt-0.5 text-xs", state.kind === "failed" ? "text-danger" : "text-muted")}>
          {state.text}
        </p>
      )}
    </div>
  );
}
