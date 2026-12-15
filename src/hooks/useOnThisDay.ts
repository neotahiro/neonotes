"use client";
import { useCallback, useEffect, useState } from "react";
import { isOnThisDay, setOnThisDay } from "@/lib/onThisDay";

const EVENT = "noenotes-onthisday-change";

/** The "On this day" switch, shared by the profile menu and the start screen. */
export function useOnThisDaySwitch(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(isOnThisDay());
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  const change = useCallback((next: boolean) => {
    setOnThisDay(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [on, change];
}
