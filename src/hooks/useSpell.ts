"use client";
import { useEffect, useReducer } from "react";
import { addWord, getChecker, getPersonal, ignoreWord, isEnabled, loadChecker, setEnabled, setPersonal, subscribe } from "@/lib/spell/service";

/** The spell checker's state for a component: re-renders whenever the switch, the word list or the dictionary changes. */
export function useSpell() {
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribe(bump), []);
  const enabled = isEnabled();
  useEffect(() => { if (enabled) void loadChecker(); }, [enabled]);
  return { enabled, checker: getChecker(), personal: getPersonal(), version, setEnabled, setPersonal, addWord, ignoreWord };
}
