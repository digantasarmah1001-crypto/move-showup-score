"use client";
// Testing tools (demo clock, "Jump to start time", tester page) are hidden from real users.
// Only in the browser-only HW2 version: the live app is for real people, so they are always off there.
import { useSyncExternalStore } from "react";
import { REMOTE } from "./remote";

const KEY = "move-demo-tools";
const listeners = new Set<() => void>();

function read(): boolean {
  if (typeof window === "undefined" || REMOTE) return false;
  const q = new URLSearchParams(window.location.search).get("demo");
  if (q === "1" || q === "0") window.localStorage.setItem(KEY, q);
  const v = window.localStorage.getItem(KEY);
  return v === null ? true : v === "1";
}

export function setDemoTools(on: boolean) {
  window.localStorage.setItem(KEY, on ? "1" : "0");
  listeners.forEach((l) => l());
}

export function useDemoTools(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => false);
}
