"use client";
// Testing tools (demo clock, "Jump to start time", tester page) are hidden from real users.
// On by default only in the browser-only HW2 version. Testers switch them on in Profile,
// or by opening any page with ?demo=1 (and off with ?demo=0).
import { useSyncExternalStore } from "react";
import { REMOTE } from "./remote";

const KEY = "move-demo-tools";
const listeners = new Set<() => void>();

function read(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search).get("demo");
  if (q === "1" || q === "0") window.localStorage.setItem(KEY, q);
  const v = window.localStorage.getItem(KEY);
  return v === null ? !REMOTE : v === "1";
}

export function setDemoTools(on: boolean) {
  window.localStorage.setItem(KEY, on ? "1" : "0");
  listeners.forEach((l) => l());
}

export function useDemoTools(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => false);
}
