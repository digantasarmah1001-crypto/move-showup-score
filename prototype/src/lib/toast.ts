"use client";
// Tiny global toast ("You're in ✓ · Undo"), shown above the tab bar.
import { useSyncExternalStore } from "react";

export type Toast = { id: number; text: string; action?: { label: string; run: () => void } } | null;
let current: Toast = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function showToast(text: string, action?: { label: string; run: () => void }, ms = 5000) {
  current = { id: Date.now(), text, action };
  listeners.forEach((l) => l());
  if (timer) clearTimeout(timer);
  timer = setTimeout(hideToast, ms);
}
export function hideToast() { current = null; listeners.forEach((l) => l()); }
export function useToast(): Toast {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => null);
}
