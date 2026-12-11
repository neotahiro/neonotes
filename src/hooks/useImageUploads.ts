"use client";
import { useEffect, useState } from "react";
import { getImageService } from "@/lib/images/service";

const RETRY_MS = 20_000;

/** Keeps pictures flowing up to Google Drive, and says how many are still waiting. */
export function useImageUploads(): number {
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const service = getImageService();
    const unsubscribe = service.subscribe(setPending);
    const go = () => { void service.uploadPending(); };
    const onVisible = () => { if (document.visibilityState === "visible") go(); };
    go();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", onVisible);
    // While anything is waiting, try again from time to time.
    const timer = window.setInterval(() => { if (service.pendingCount() > 0) go(); }, RETRY_MS);
    return () => {
      unsubscribe();
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);

  return pending;
}
