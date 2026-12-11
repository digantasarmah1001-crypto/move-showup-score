"use client";
import Link from "next/link";
import { useDB } from "@/lib/useDB";
import { me } from "@/lib/store";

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
        <div className="welcome-hero">
          <h1>Meet people.<br />Move. <span className="lime">Right now.</span></h1>
          <p className="muted">New in Barcelona? Join a plan that starts in the next few hours, with people who actually show up.</p>
        </div>
        <div className="welcome-points">
          <div className="welcome-point"><span className="ico">⏱️</span><span><b>Plans starting soon</b><span className="muted small">padel, a run, a drink, a walk, tonight</span></span></div>
          <div className="welcome-point"><span className="ico">🪪</span><span><b>Everyone is ID-verified</b><span className="muted small">no fake profiles, no strangers you can&apos;t trust</span></span></div>
          <div className="welcome-point"><span className="ico">✅</span><span><b>See who shows up</b><span className="muted small">every person has a show-up score</span></span></div>
        </div>
      </div>
      <div className="welcome-foot">
        <Link href={signedIn ? "/" : "/join"} className="btn" data-testid="get-started">{signedIn ? "Go to tonight's plans" : "Get started"}</Link>
        <p className="muted small center-text">Free to join · takes 1 minute</p>
      </div>
    </>
  );
}
