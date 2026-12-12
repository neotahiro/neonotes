"use client";
import { useEffect, useState } from "react";

/** True while the screen matches a CSS media query, e.g. "(min-width: 640px)". False until the page is ready. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
