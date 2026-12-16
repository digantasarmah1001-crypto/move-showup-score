"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH;
const SEEN_KEY = "move-splash-seen";

export type Scene = "morning" | "afternoon" | "evening" | "night";

// Morning 05:00-09:59, day 10:00-15:59, evening 16:00-20:59, night 21:00-04:59.
export function sceneFor(t: number): Scene {
  const h = new Date(t).getHours();
  if (h >= 5 && h < 10) return "morning";
  if (h >= 10 && h < 16) return "afternoon";
  if (h >= 16 && h < 21) return "evening";
  return "night";
}

// Once per app open: a new tab or reopening the app shows it again, moving around inside the app does not.
export const clearPendingSplash = () => document.documentElement.classList.remove("splash-pending");
export const splashSeen = () => { try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return true; } };
const markSeen = () => { try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode */ } };

// Welcome back screen for members: full-screen Barcelona artwork for the time of day (sunrise, day, sunset, night).
export function Splash({ t, onDone }: { t: number; onDone: () => void }) {
  const scene = sceneFor(t);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  const close = useCallback(() => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    window.setTimeout(onDone, 380);
  }, [onDone]);

  useEffect(() => {
    document.documentElement.classList.remove("splash-pending"); // the real welcome screen is up now
    markSeen();
    ref.current?.focus();
    const timer = window.setTimeout(close, 2400);
    const onKey = () => close();
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, [close]);

  return (
    <div ref={ref} className={`splash scene-${scene}${leaving ? " out" : ""}`} role="dialog" aria-modal="true"
      aria-label="Welcome to MOVE!" tabIndex={-1} onClick={close} data-testid="splash" data-scene={scene}>
      {/* The artwork carries the logo, MOVE! and "Let's start meeting" itself. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
      <img className="splash-art" src={`${BASE}/img/scene-${scene}.jpg`} alt="MOVE! Let's start meeting" />
    </div>
  );
}
