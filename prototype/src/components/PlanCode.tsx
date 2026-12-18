"use client";
import { useEffect, useState } from "react";
import { attendees, checkInWithCode, hasCheckedIn, knownCode, startPlan } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { Avatar } from "./ui";
import type { DB, Plan } from "@/lib/types";

// The host's side: the plan code to show people as they arrive, and who has checked in so far.
export function HostCode({ db, plan }: { db: DB; plan: Plan }) {
  const [code, setCode] = useState<string | undefined>(() => knownCode(plan.id));
  useEffect(() => {
    if (code) return;
    let gone = false;
    void startPlan(plan.id).then((r) => { if (!gone && r.code) setCode(r.code); }); // already started: gives the same code
    return () => { gone = true; };
  }, [plan.id, code]);
  const guests = attendees(db, plan).filter((u) => u.id !== plan.hostId);
  const inCount = guests.filter((u) => hasCheckedIn(db, plan, u.id)).length;
  return (
    <section className="card stack-sm" data-testid="host-code">
      <div className="row-between">
        <b>Plan code</b>
        <b className="meet-code" data-testid="plan-code">{code ?? "····"}</b>
      </div>
      <p className="small warn-text">Share this code only in person. Show it to each person when they arrive.</p>
      <p className="small muted">{inCount} of {guests.length} checked in. You don&apos;t need everyone to start.</p>
      <div className="people">
        {guests.map((u) => (
          <div key={u.id} className="person small">
            <Avatar user={u} size={30} />
            <span className="grow">{u.name}</span>
            {hasCheckedIn(db, plan, u.id) ? <b className="ok-text" data-testid={`in-${u.id}`}>Checked in</b> : <span className="muted">Not yet</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

// The host's button to start the plan (gets the code and checks them in).
export function StartPlanButton({ plan }: { plan: Plan }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn trust" disabled={busy} data-testid="start-plan" onClick={async () => {
      setBusy(true);
      const r = await startPlan(plan.id);
      setBusy(false);
      if (r.error) showToast(r.error);
    }}>{busy ? "Starting…" : "Start the plan"}</button>
  );
}

// A guest's check-in: type the code the host shows you in person.
export function CodeEntry({ plan }: { plan: Plan }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setBusy(true); setError(null);
    const r = await checkInWithCode(plan.id, typed);
    setBusy(false);
    if (r.ok) showToast("You're checked in");
    else { setError(r.error ?? null); setTyped(""); }
  }
  return (
    <>
      <div className="hint">{error ? <span className="field-error" role="alert" data-testid="code-error">{error}</span> : "Ask the host for the plan code when you arrive"}</div>
      <form className="chat-input meet-row" onSubmit={(e) => { e.preventDefault(); if (typed.length === 4 && !busy) void send(); }}>
        <input inputMode="numeric" autoComplete="off" maxLength={4} value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
          placeholder="Plan code" aria-label="The host's plan code" data-testid="code-input" />
        <button className="btn trust sm" style={{ width: "auto", padding: "10px 16px" }} disabled={busy || typed.length !== 4} data-testid="code-send">Check in</button>
      </form>
    </>
  );
}
