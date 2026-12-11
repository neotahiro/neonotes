"use client";
import { useCallback, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";
import { useImageSource } from "@/hooks/useImageSource";
import type { ViewerImage } from "./imageViewer";

interface LightboxProps {
  images: ViewerImage[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}

const SWIPE_PX = 50;

/** Shows a note's pictures full screen. Step through them with the arrows, the arrow keys, or a swipe. */
export function ImageLightbox({ images, index, onIndex, onClose }: LightboxProps) {
  const image = images[index];
  const { src, status, markMissing } = useImageSource(image?.id ?? null);
  const swipeFrom = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const step = useCallback(
    (by: number) => {
      const next = index + by;
      if (next >= 0 && next < images.length) onIndex(next);
    },
    [index, images.length, onIndex],
  );

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, step]);

  if (!image) return null;

  const arrow = "absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70 disabled:hidden";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Picture viewer"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
      onClick={onClose}
      onPointerDown={(e) => { swipeFrom.current = e.clientX; }}
      onPointerUp={(e) => {
        const from = swipeFrom.current;
        swipeFrom.current = null;
        if (from !== null && Math.abs(e.clientX - from) > SWIPE_PX) step(e.clientX < from ? 1 : -1);
      }}
    >
      <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70">
        <X className="h-5 w-5" />
      </button>
      {images.length > 1 && (
        <>
          <button type="button" aria-label="Previous picture" disabled={index === 0} onClick={(e) => { e.stopPropagation(); step(-1); }} className={`${arrow} left-3`}>
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button type="button" aria-label="Next picture" disabled={index === images.length - 1} onClick={(e) => { e.stopPropagation(); step(1); }} className={`${arrow} right-3`}>
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      {status === "missing" ? (
        <div className="flex flex-col items-center gap-2 text-white/80" onClick={(e) => e.stopPropagation()}>
          <ImageOff className="h-8 w-8" strokeWidth={1.5} />
          <p className="text-sm">This picture isn’t available offline.</p>
        </div>
      ) : (
        src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={image.alt}
            onError={markMissing}
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80vh] max-w-full select-none rounded-lg object-contain"
            style={{ touchAction: "pinch-zoom" }}
          />
        )
      )}

      <div className="mt-3 max-w-xl text-center text-white/85" onClick={(e) => e.stopPropagation()}>
        {image.caption && <p className="font-serif text-base italic">{image.caption}</p>}
        {images.length > 1 && <p className="mt-1 text-xs text-white/60">{index + 1} of {images.length}</p>}
      </div>
    </div>,
    document.body,
  );
}
