"use client";
import { useEffect, useState } from "react";
import { meet } from "@/lib/remote";
import { refresh, userById } from "@/lib/store";
import { showToast } from "@/lib/toast";
import type { DB, Plan } from "@/lib/types";

// "Met in person?": swap 4-digit codes with the people you meet. It proves you were both there,
// checks you both in, and a "didn't come" between two people who met doesn't count.
export function MeetCard({ db, plan }: { db: DB; plan: Plan }) {
  const [code, setCode] = useState<string | null>(null);
  const [met, setMet] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = db.me!;

  useEffect(() => {
    let gone = false;
    meet.myCode(plan.id).then((c) => { if (!gone) setCode(c); }).catch((e) => { if (!gone) setError(e instanceof Error ? e.message : null); });
    meet.metWith(plan.id, me).then((ids) => { if (!gone) setMet(ids); }).catch(() => {});
    return () => { gone = true; };
  }, [plan.id, me]);

  async function confirm() {
    if (!/^\d{4}$/.test(typed.trim())) { setError("Type the 4 numbers on their screen."); return; }
    setBusy(true); setError(null);
    try {
      const other = await meet.confirm(plan.id, typed.trim());
      if (!other) setError("That code doesn't match anyone in this plan. Check it with them.");
      else {
        setMet((m) => (m.includes(other) ? m : [...m, other]));
        setTyped("");
        showToast(`You and ${userById(db, other)?.name ?? "them"} met ✓`);
        void refresh();
      }
    } catch (e) {
      setError(e instanceof Error && /too many/i.test(e.message) ? "Too many wrong codes for this plan." : "Couldn't check the code. Try again.");
    }
    setBusy(false);
  }

  const names = met.map((id) => userById(db, id)?.name).filter(Boolean);
  return (
    <section className="card stack-sm" data-testid="meet-card">
      <b>Met in person?</b>
      <p className="small muted">Swap codes with the people you meet. It shows you were both there and checks you in.</p>
      <div className="row-between">
        <span className="small muted">Your code</span>
        <b className="meet-code" data-testid="my-meet-code">{code ?? "····"}</b>
      </div>
      <div className="chat-input meet-row">
        <input inputMode="numeric" maxLength={4} value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} placeholder="Their code" aria-label="Their meet code" data-testid="meet-input" />
        <button className="btn sm" style={{ width: "auto", padding: "10px 16px" }} disabled={busy || typed.length !== 4} onClick={() => void confirm()} data-testid="meet-confirm">Confirm</button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {names.length > 0 && <p className="small" data-testid="met-list">Met in person ✓ {names.join(", ")}</p>}
    </section>
  );
}
