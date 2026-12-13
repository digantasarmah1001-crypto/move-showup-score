"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signUp } from "@/lib/store";

const AREAS = ["Poblenou", "Barceloneta", "Gràcia", "El Born", "Eixample", "Sants"];

export default function JoinPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [area, setArea] = useState("Poblenou");
  const [idState, setIdState] = useState<"none" | "checking" | "done">("none");
  const [consent, setConsent] = useState(false);

  function verify() {
    setIdState("checking");
    setTimeout(() => setIdState("done"), 1200);
  }

  const ready = name.trim().length >= 2 && idState === "done";
  return (
    <div className="stack">
      <div>
        <p className="muted small">Step 1 of 1 · about a minute</p>
        <h1>Join MOVE!</h1>
        <p className="muted">Plans for the next few hours in Barcelona, with people who actually show up.</p>
      </div>

      <label className="field">
        <span>Your first name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ana" data-testid="name" autoComplete="given-name" />
      </label>
      <label className="field">
        <span>Your neighbourhood</span>
        <select value={area} onChange={(e) => setArea(e.target.value)} data-testid="area">
          {AREAS.map((a) => <option key={a}>{a}</option>)}
        </select>
      </label>

      <div className="card">
        <div className="row-between"><b>🪪 ID check</b><span className="tag">demo</span></div>
        <p className="small" style={{ marginTop: 6 }}><b>Why:</b> so everyone you meet is a real, verified person. Only “verified” is kept; the photo is deleted.</p>
        <p className="muted small" style={{ marginTop: 4 }}>In this prototype the check is simulated: nothing is collected.</p>
        {idState !== "done" && (
          <label className="check small">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
            I agree to an ID + selfie check. A free check without a selfie is also available.
          </label>
        )}
        {idState === "none" && <button className="btn ghost sm" disabled={!consent} onClick={verify} data-testid="verify">Verify my ID</button>}
        {idState === "checking" && <button className="btn ghost sm" disabled>Checking…</button>}
        {idState === "done" && <div className="ok" data-testid="verified">✓ Verified</div>}
      </div>

      <div className="sticky-bar">
        {!ready && <div className="hint">{name.trim().length < 2 ? "Add your first name" : "Verify your ID to continue"}</div>}
        <button className="btn" disabled={!ready} data-testid="continue" onClick={() => { signUp(name, area, true); router.replace("/"); }}>
          Continue
        </button>
      </div>
    </div>
  );
}
