"use client";
import { useContext, useEffect, useState, type CSSProperties } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, ImageOff, Maximize2, RefreshCw, Trash2 } from "lucide-react";
import { useImageSource } from "@/hooks/useImageSource";
import { MAX_ALT, MAX_CAPTION } from "@/lib/images/attrs";
import type { ImageAlign, ImageSize } from "@/lib/images/codec";
import { cn } from "@/lib/utils";
import { ImageViewerContext } from "./imageViewer";

const SIZES: { value: ImageSize; label: string; title: string }[] = [
  { value: "s", label: "S", title: "Small" },
  { value: "m", label: "M", title: "Medium" },
  { value: "l", label: "L", title: "Large" },
  { value: "full", label: "Full", title: "Full width" },
];
const ALIGNS: { value: ImageAlign; label: string; icon: typeof AlignLeft }[] = [
  { value: "left", label: "Align left", icon: AlignLeft },
  { value: "center", label: "Align centre", icon: AlignCenter },
  { value: "right", label: "Align right", icon: AlignRight },
];

const barButton = "flex h-7 shrink-0 items-center justify-center rounded-md px-2 text-xs transition-colors hover:bg-hover";
const field = "h-8 w-full rounded-md border border-line-strong bg-paper px-2.5 text-sm outline-none focus-visible:border-accent";

/** How a picture looks and behaves inside a note. */
export function NoteImageView({ node, selected, updateAttributes, deleteNode }: NodeViewProps) {
  const { id, width, height, size, align, alt, caption, blur } = node.attrs as {
    id: string | null; width: number; height: number; size: ImageSize; align: ImageAlign; alt: string; caption: string; blur: string;
  };
  const open = useContext(ImageViewerContext);
  const { src, status, attempt, markMissing, retry } = useImageSource(id);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => setLoaded(false), [src, attempt]);

  const ratio = `${width} / ${height}`;
  const boxStyle = { aspectRatio: ratio, "--ar": width / height } as CSSProperties;

  return (
    <NodeViewWrapper as="figure" className="note-image" data-size={size} data-align={align} data-note-image={id ?? undefined}>
      <div className="note-image-box" style={{ "--ar": width / height } as CSSProperties}>
        {selected && (
          <div
            role="toolbar"
            aria-label="Picture"
            contentEditable={false}
            className="absolute -top-11 left-1/2 z-20 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-xl border border-line bg-paper p-1 shadow-lg"
          >
            {SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                title={s.title}
                aria-label={s.title}
                aria-pressed={size === s.value}
                onClick={() => updateAttributes({ size: s.value })}
                className={cn(barButton, size === s.value ? "bg-accent-soft font-medium text-accent" : "text-muted hover:text-ink")}
              >
                {s.label}
              </button>
            ))}
            <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden />
            {ALIGNS.map((a) => (
              <button
                key={a.value}
                type="button"
                title={a.label}
                aria-label={a.label}
                aria-pressed={align === a.value}
                onClick={() => updateAttributes({ align: a.value })}
                className={cn(barButton, "w-7 px-0", align === a.value ? "bg-accent-soft text-accent" : "text-muted hover:text-ink")}
              >
                <a.icon className="h-4 w-4" strokeWidth={1.75} />
              </button>
            ))}
            <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden />
            <button type="button" title="View full screen" aria-label="View full screen" onClick={() => id && open(id)} className={cn(barButton, "w-7 px-0 text-muted hover:text-ink")}>
              <Maximize2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button type="button" title="Remove picture" aria-label="Remove picture" onClick={deleteNode} className={cn(barButton, "w-7 px-0 text-muted hover:text-danger")}>
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}

        <div
          data-drag-handle
          style={boxStyle}
          onDoubleClick={() => id && status === "ready" && open(id)}
          className={cn(
            "relative w-full overflow-hidden rounded-xl bg-hover ring-1 ring-black/5 dark:ring-white/10",
            selected && "outline outline-2 outline-offset-2 outline-accent",
          )}
        >
          {blur && !loaded && (
            // A blurry stand-in while the real picture loads, so the page doesn't jump.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={blur} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover blur-md" draggable={false} />
          )}
          {status === "missing" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-sm text-muted">
              <ImageOff className="h-6 w-6" strokeWidth={1.5} />
              <span>Not available offline</span>
              <button type="button" onClick={retry} className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-hover hover:text-ink">
                <RefreshCw className="h-3 w-3" /> Try again
              </button>
            </div>
          ) : (
            src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${src}-${attempt}`}
                src={src}
                alt={alt}
                width={width}
                height={height}
                draggable={false}
                onLoad={() => setLoaded(true)}
                onError={markMissing}
                className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
              />
            )
          )}
        </div>

        {caption && !selected && <figcaption className="note-image-caption">{caption}</figcaption>}
      </div>

      {selected && (
        <div contentEditable={false} className="mx-auto mt-3 w-full max-w-md space-y-1.5">
          <input
            value={caption}
            maxLength={MAX_CAPTION}
            onChange={(e) => updateAttributes({ caption: e.target.value })}
            placeholder="Add a caption"
            aria-label="Caption"
            className={field}
          />
          <input
            value={alt}
            maxLength={MAX_ALT}
            onChange={(e) => updateAttributes({ alt: e.target.value })}
            placeholder="Describe the picture (read aloud by screen readers)"
            aria-label="Description for screen readers"
            className={field}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}
