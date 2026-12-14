"use client";
import { useEffect, useState } from "react";

// Form drafts survive a page refresh: kept in sessionStorage (this tab only) until sent or discarded.
// Pages render only on the client after the local data loads, so reading storage on first render is safe.
const PREFIX = "move-draft:";

export function useDraft<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = sessionStorage.getItem(PREFIX + key);
      return raw ? { ...initial, ...JSON.parse(raw) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { sessionStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or blocked: keep working */ }
  }, [key, value]);
  return [value, setValue];
}

export function clearDraft(key: string) {
  try { sessionStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}
