"use client";
import { useCallback, useEffect, useState } from "react";
import { imageUrl } from "@/lib/images/codec";
import { getImageService } from "@/lib/images/service";

export type ImageStatus = "checking" | "ready" | "missing";

/**
 * Where to load a picture from: this device if it is stored here (a picture you just added, still on its way to Drive),
 * otherwise Google Drive through the app. If it can't be loaded (for example, offline and never opened before), it is
 * marked missing, and tried again when the connection returns.
 */
export function useImageSource(id: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  const [status, setStatus] = useState<ImageStatus>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) {
      setStatus("missing");
      return;
    }
    let alive = true;
    setStatus("checking");
    getImageService()
      .localUrl(id)
      .catch(() => null)
      .then((local) => {
        if (!alive) return;
        setSrc(local ?? imageUrl(id));
        setStatus("ready");
      });
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  useEffect(() => {
    if (status !== "missing") return;
    const retry = () => setAttempt((n) => n + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [status]);

  const markMissing = useCallback(() => setStatus("missing"), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { src, status, attempt, markMissing, retry };
}
