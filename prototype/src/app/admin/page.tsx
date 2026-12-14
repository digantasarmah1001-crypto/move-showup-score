"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useDB } from "@/lib/useDB";
import { northStar, REMOTE } from "@/lib/store";
import { supabase } from "@/lib/remote";

// Analytics funnel (HW3): the five key events, counted per person across everyone, for the MOVE! team.
const STEPS = [
  { key: "signup", label: "Signed up" },
  { key: "join_plan", label: "Joined a plan" },
  { key: "check_in", label: "Checked in" },
  { key: "ratings_submitted", label: "Rated the group" },
  { key: "plan_completed", label: "Completed a plan" },
];
type Row = { step: string; people: number; total: number };
type Stars = { signups: number; completed_plans: number };

export default function Admin() {
  const db = useDB();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<{ rows: Row[]; stars: Stars } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signedIn = !!db?.me;

  useEffect(() => {
    if (!REMOTE || !signedIn) return;
    let live = true;
    Promise.all([supabase!.rpc("admin_funnel", { p_days: days }), supabase!.rpc("admin_north_stars", { p_days: days })]).then(([f, n]) => {
      if (!live) return;
      if (f.error || n.error) { setError((f.error ?? n.error)!.message); return; }
      setError(null);
      setData({ rows: (f.data as Row[]).map((r) => ({ ...r, people: Number(r.people), total: Number(r.total) })), stars: (n.data as Stars[])[0] });
    });
    return () => { live = false; };
  }, [days, signedIn]);

  if (!db) return null;
  if (!signedIn) return <div className="stack"><h1>Analytics funnel</h1><p className="muted">Sign in with a team account to see this page.</p><Link href="/join" className="btn">Sign in</Link></div>;

  // Browser-only mode (HW2): the same funnel, counted from this device's events.
  const view = REMOTE ? data : {
    rows: STEPS.map((s) => ({ step: s.key, people: db.events.some((e) => e.name === s.key) ? 1 : 0, total: db.events.filter((e) => e.name === s.key).length })),
    stars: { signups: northStar(db).signups, completed_plans: northStar(db).completedPlans },
  };

  return (
    <div className="stack">
      <div>
        <h1>Analytics funnel</h1>
        <p className="muted">Real people only, last {days} days. Each step counts people who did it at least once.</p>
      </div>
      <div className="chips">
        {[7, 14, 30].map((d) => <button key={d} className={`pill ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>{d} days</button>)}
      </div>
      {error && <div className="card"><b>This page is for the MOVE! team.</b><p className="small muted" style={{ marginTop: 6 }}>Ask the team to mark your account as admin in Supabase (profiles, is_admin).</p></div>}
      {!error && !view && <div className="skel" style={{ height: 260 }} />}
      {!error && view && (
        <>
          <div className="grid2">
            <div className="card stat"><span className="muted small">North Star 1: new verified sign-ups</span><b data-testid="ns-signups">{view.stars.signups}</b></div>
            <div className="card stat"><span className="muted small">North Star 2: completed plans</span><b data-testid="ns-completed">{view.stars.completed_plans}</b></div>
          </div>
          <section className="card funnel" data-testid="funnel">
            {STEPS.map((s, i) => {
              const row = view.rows.find((r) => r.step === s.key) ?? { people: 0, total: 0 };
              const first = view.rows.find((r) => r.step === STEPS[0].key)?.people || 0;
              const prev = i === 0 ? null : view.rows.find((r) => r.step === STEPS[i - 1].key)?.people ?? 0;
              const width = first ? Math.max(2, Math.round((row.people / first) * 100)) : 0;
              return (
                <div key={s.key} className="funnel-row">
                  <div className="row-between small"><b>{s.label}</b><span><b>{row.people}</b> {row.people === 1 ? "person" : "people"}{prev ? <span className="muted"> · {Math.round((row.people / prev) * 100)}% of the step before</span> : null}</span></div>
                  <div className="funnel-bar"><div style={{ width: `${width}%` }} /></div>
                </div>
              );
            })}
          </section>
          <p className="small muted">Demo people never count. Events are stored in the database (events table) as people use the app.</p>
        </>
      )}
    </div>
  );
}
