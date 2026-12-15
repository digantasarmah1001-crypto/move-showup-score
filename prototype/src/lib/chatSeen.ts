"use client";
// When this phone last looked at each plan's chat, to show "new messages" (kept on this phone).
import { useSyncExternalStore } from "react";

const KEY = "move-chat-seen";
const listeners = new Set<() => void>();
let cache: Record<string, number> | null = null;

function all(): Record<string, number> {
  if (cache) return cache;
  try { cache = JSON.parse(window.localStorage.getItem(KEY) ?? "{}"); } catch { cache = {}; }
  return cache!;
}

export function markChatSeen(planId: string, at = Date.now()) {
  const next = { ...all(), [planId]: Math.max(at, all()[planId] ?? 0) };
  cache = next;
  window.localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function useChatSeen(): Record<string, number> {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); },
    () => (typeof window === "undefined" ? {} : all()), () => ({}));
}
