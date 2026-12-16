"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH;
const SEEN_KEY = "move-splash-seen";

export type Scene = "morning" | "afternoon" | "evening" | "night";

// Same hours as Today's title: morning 5–12, afternoon 12–18, evening 18–21, night after that.
export function sceneFor(t: number): Scene {
  const h = new Date(t).getHours();
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 18) return "afternoon";
  if (h >= 18 && h < 21) return "evening";
  return "night";
}

// Once per app open: a new tab or reopening the app shows it again, moving around inside the app does not.
export const splashSeen = () => { try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return true; } };
const markSeen = () => { try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode */ } };

// Welcome back screen for members: a Barcelona photo for the time of day, low on the screen, with the brand in the sky above it.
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
      {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
      <img className="splash-bg" src={`${BASE}/img/scene-${scene}.jpg`} alt="" />
      <div className="splash-brand">
        <div className="splash-mark">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, tiny SVG */}
          <img className="splash-logo" src={`${BASE}/logo.svg`} alt="" width={84} height={84} />
          <span className="splash-name">MOVE!</span>
        </div>
        <p className="splash-tagline" aria-label="Let's start meeting"><span>Let&apos;s start</span><span>meeting</span></p>
      </div>
      <span className="splash-skip">Tap to continue</span>
    </div>
  );
}
