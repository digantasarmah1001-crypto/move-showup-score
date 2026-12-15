"use client";
import { useRouter } from "next/navigation";
import { clearDraft, useDraft } from "@/lib/draft";
import { Icon } from "@/components/Icon";
import { me, REMOTE, signUp } from "@/lib/store";
import { useDB } from "@/lib/useDB";
import { SignIn } from "@/components/SignIn";
import { useEffect, useState } from "react";

import { AREAS } from "@/lib/places";

// Whole years between a date of birth (YYYY-MM-DD) and today.
function ageOn(today: Date, dob: string) {
  const [y, m, d] = dob.split("-").map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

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
  const [today] = useState(() => new Date());
  const [d, setD] = useDraft("join", { name: "", area: "Poblenou", dob: "", consent: false, idState: "none" as "none" | "checking" | "done" });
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

  // 18 and over: the date of birth is checked here and never sent or stored.
  const age = d.dob ? ageOn(today, d.dob) : null;
  const adult = age !== null && age >= 18 && age < 120;
  const ready = name.trim().length >= 2 && adult && idState === "done";
  return (
    <div className="stack">
      <div>
        <h1>About you</h1>
        <p className="muted">{REMOTE ? "Step 2 of 2. " : ""}Your first name, neighbourhood and an ID check. Then you&apos;ll see plans starting soon.</p>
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

      <label className="field">
        <span>Your date of birth</span>
        <input type="date" value={d.dob} max={today.toISOString().slice(0, 10)} onChange={(e) => set({ dob: e.target.value })} data-testid="dob" />
        {age !== null && !adult ? <span className="field-error" role="alert">MOVE! is for people aged 18 and over.</span>
          : <span className="note">Only used to check you&apos;re 18 or over. It isn&apos;t saved.</span>}
      </label>

      <div className="card">
        <div className="row-between"><b className="with-ic"><Icon name="id" /> ID check</b><span className="tag">demo</span></div>
        <p className="small" style={{ marginTop: 6 }}><b>Why:</b> so everyone you meet is a real, verified person. Only “verified” is kept; the photo is deleted.</p>
        <p className="muted small" style={{ marginTop: 4 }}>For now the check is simulated: nothing is collected or stored.</p>
        {idState !== "done" && (
          <label className="check small">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
            I agree to an ID and selfie check.
          </label>
        )}
        {idState === "none" && d.idState !== "checking" && <button className="btn ghost sm" disabled={!consent} onClick={verify} data-testid="verify">Verify my ID</button>}
        {d.idState === "checking" && <button className="btn ghost sm" disabled>Checking…</button>}
        {idState === "done" && <div className="ok" data-testid="verified">✓ Verified</div>}
      </div>

      <div className="sticky-bar">
        {!ready && <div className="hint">{name.trim().length < 2 ? "Add your first name" : !adult ? "Add your date of birth (18 or over)" : "Verify your ID to continue"}</div>}
        <button className="btn" disabled={!ready || saving} data-testid="continue" onClick={async () => {
          setSaving(true);
          // The page moves on to Today by itself once the profile exists (see JoinPage).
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
