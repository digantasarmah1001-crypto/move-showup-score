"use client";
import Link from "next/link";
import { useDB } from "@/lib/useDB";
import { me } from "@/lib/store";
import { Icon } from "@/components/Icon";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH;

// The first screen after the app opens: what MOVE! is, in three lines, and one button.
export default function Welcome() {
  const db = useDB();
  const signedIn = db ? !!me(db) : false;
  return (
    <>
      <div>
        <div className="welcome-logo">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, tiny SVG */}
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH}/logo.svg`} alt="" width={34} height={34} /> MOVE!
        </div>
        <div className="welcome-photos" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          {["padel", "sunset", "tapas"].map((k) => <img key={k} src={`${BASE}/img/${k}.jpg`} alt="" />)}
        </div>
        <div className="welcome-hero">
          <h1>Something to do today, with people who <span className="accent">show up</span></h1>
          <p className="muted">New in Barcelona? Join a plan that starts in the next few hours.</p>
        </div>
        <div className="welcome-points">
          <div className="welcome-point"><span className="ico"><Icon name="clock" /></span><span><b>Plans starting soon</b><span className="muted small">Padel, a run, a drink or a walk, in the next few hours</span></span></div>
          <div className="welcome-point"><span className="ico"><Icon name="id" /></span><span><b>Everyone is ID-verified</b><span className="muted small">You know who you&apos;re meeting</span></span></div>
          <div className="welcome-point"><span className="ico"><Icon name="check" /></span><span><b>See who shows up</b><span className="muted small">Everyone has a show-up score</span></span></div>
        </div>
      </div>
      <div className="welcome-foot">
        <Link href={signedIn ? "/" : "/join"} className="btn" data-testid="get-started">{signedIn ? "Go to today's plans" : "Get started"}</Link>
        <p className="muted small center-text">Free. Sign-up takes a minute.</p>
      </div>
    </>
  );
}
