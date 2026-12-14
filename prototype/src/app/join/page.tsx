"use client";
import { useRouter } from "next/navigation";
import { clearDraft, useDraft } from "@/lib/draft";
import { Icon } from "@/components/Icon";
import { me, REMOTE, signUp } from "@/lib/store";
import { useDB } from "@/lib/useDB";
import { SignIn } from "@/components/SignIn";
import { useEffect, useState } from "react";

const AREAS = ["Poblenou", "Barceloneta", "Gràcia", "El Born", "Eixample", "Sants"];

export default function JoinPage() {
  const db = useDB();
  const router = useRouter();
  const done = !!(db && me(db));
  useEffect(() => { if (done) router.replace("/"); }, [done, router]);
  if (!db || done) return null;
  // HW3: first sign in (Google or email), then fill in the profile.
  if (REMOTE && !db.account) return <SignIn />;
  return <Profile />;
}

function Profile() {
  const [saving, setSaving] = useState(false);
  const [d, setD] = useDraft("join", { name: "", area: "Poblenou", consent: false, idState: "none" as "none" | "checking" | "done" });
  const set = (patch: Partial<typeof d>) => setD((prev) => ({ ...prev, ...patch }));
  const { name, area, consent } = d;
  // A check that was mid-way when the page reloaded starts again instead of hanging.
  const idState = d.idState === "checking" ? "none" : d.idState;
  const setName = (v: string) => set({ name: v });
  const setArea = (v: string) => set({ area: v });
  const setConsent = (v: boolean) => set({ consent: v });

  function verify() {
    set({ idState: "checking" });
    setTimeout(() => set({ idState: "done" }), 1200);
  }

  const ready = name.trim().length >= 2 && idState === "done";
  return (
    <div className="stack">
      <div>
        <h1>Join MOVE!</h1>
        <p className="muted">Takes about a minute. Then you&apos;ll see plans starting soon near you.</p>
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
        <div className="row-between"><b className="with-ic"><Icon name="id" /> ID check</b><span className="tag">demo</span></div>
        <p className="small" style={{ marginTop: 6 }}><b>Why:</b> so everyone you meet is a real, verified person. Only “verified” is kept; the photo is deleted.</p>
        <p className="muted small" style={{ marginTop: 4 }}>In this prototype the check is simulated: nothing is collected.</p>
        {idState !== "done" && (
          <label className="check small">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
            I agree to an ID + selfie check. A free check without a selfie is also available.
          </label>
        )}
        {idState === "none" && d.idState !== "checking" && <button className="btn ghost sm" disabled={!consent} onClick={verify} data-testid="verify">Verify my ID</button>}
        {d.idState === "checking" && <button className="btn ghost sm" disabled>Checking…</button>}
        {idState === "done" && <div className="ok" data-testid="verified">✓ Verified</div>}
      </div>

      <div className="sticky-bar">
        {!ready && <div className="hint">{name.trim().length < 2 ? "Add your first name" : "Verify your ID to continue"}</div>}
        <button className="btn" disabled={!ready || saving} data-testid="continue" onClick={async () => {
          setSaving(true);
          // The page moves on to Tonight by itself once the profile exists (see JoinPage).
          const ok = await signUp(name, area, true);
          setSaving(false);
          if (ok) clearDraft("join");
        }}>
          {saving ? "Saving…" : "Continue"}
        </button>
      </div>
    </div>
  );
}
