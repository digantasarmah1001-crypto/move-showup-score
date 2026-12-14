"use client";
import { useSyncExternalStore } from "react";
import { getSnapshot, savesPending, subscribe } from "./store";
import type { DB } from "./types";

// Returns the browser database, or null while rendering on the server / before hydration.
export function useDB(): DB | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

// True while a change is still on its way to the database (shows "Saving…").
export function useSaving(): boolean {
  return useSyncExternalStore(subscribe, savesPending, () => false);
}
