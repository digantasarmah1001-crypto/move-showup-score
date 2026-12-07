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
      <h1>Meet people.<br /><span className="lime">Right now.</span></h1>
      <p className="muted">Plans for the next few hours in Barcelona, with people who actually show up.</p>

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
        <div className="row-between"><b>ID check</b><span className="tag">demo</span></div>
        <p className="muted small">Everyone on MOVE! is ID-verified. In this prototype the check is simulated: no document or photo is collected.</p>
        {idState !== "done" && (
          <label className="check small">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
            I agree to an ID + selfie check (a free check without a selfie is also available)
          </label>
        )}
        {idState === "none" && <button className="btn ghost" disabled={!consent} onClick={verify} data-testid="verify">🪪 Verify my ID</button>}
        {idState === "checking" && <button className="btn ghost" disabled>Checking…</button>}
        {idState === "done" && <div className="ok" data-testid="verified">✓ Verified</div>}
      </div>

      <button className="btn" disabled={!ready} data-testid="continue"
        onClick={() => { signUp(name, area, true); router.replace("/"); }}>
        Continue
      </button>
    </div>
  );
}
