"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useDB } from "@/lib/useDB";
import { me, northStar, REMOTE } from "@/lib/store";
import { clock } from "@/lib/format";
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
type Report = { at: string; plan_title: string; plan_id: string | null; reported_by: string };
type Dispute = { at: string; plan_title: string; plan_id: string | null; person: string };
type Flag = { rater: string; against_evidence: number; flagged: boolean };

export default function Admin() {
  const db = useDB();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<{ rows: Row[]; stars: Stars; reports: Report[]; disputes: Dispute[]; flags: Flag[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signedIn = !!db?.me;
  // Known from the profile already loaded: no waiting on the server to say "not for you".
  const isTeam = !REMOTE || !!(db && me(db)?.admin);

  useEffect(() => {
    if (!REMOTE || !signedIn || !isTeam) return;
    let live = true;
    Promise.all([supabase!.rpc("admin_funnel", { p_days: days }), supabase!.rpc("admin_north_stars", { p_days: days }), supabase!.rpc("admin_reports", { p_days: days }), supabase!.rpc("admin_disputes", { p_days: days }), supabase!.rpc("admin_rater_flags")]).then(([f, n, r, dsp, fl]) => {
      if (!live) return;
      if (f.error || n.error) { setError((f.error ?? n.error)!.message); return; }
      setError(null);
      setData({ rows: (f.data as Row[]).map((x) => ({ ...x, people: Number(x.people), total: Number(x.total) })), stars: (n.data as Stars[])[0], reports: r.error ? [] : (r.data as Report[]),
        disputes: dsp.error ? [] : (dsp.data as Dispute[]), flags: fl.error ? [] : (fl.data as Flag[]) });
    });
    return () => { live = false; };
  }, [days, signedIn, isTeam]);

  if (!db) return null;
  if (!signedIn) return <div className="stack"><h1>Analytics funnel</h1><p className="muted">Sign in with a team account to see this page.</p><Link href="/join" className="btn">Sign in</Link></div>;
  if (!isTeam) return <div className="stack"><h1>Analytics funnel</h1><div className="card"><b>This page is only for the MOVE! team.</b></div><Link href="/" className="btn ghost">Back to plans</Link></div>;

  // Browser-only mode (HW2): the same funnel, counted from this device's events.
  const view = REMOTE ? data : {
    rows: STEPS.map((s) => ({ step: s.key, people: db.events.some((e) => e.name === s.key) ? 1 : 0, total: db.events.filter((e) => e.name === s.key).length })),
    stars: { signups: northStar(db).signups, completed_plans: northStar(db).completedPlans },
    reports: [] as Report[], disputes: [] as Dispute[], flags: [] as Flag[],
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
      {error && <div className="card" role="alert"><b>Couldn&apos;t load the numbers.</b><p className="small muted" style={{ marginTop: 6 }}>Check your connection and open this page again.</p></div>}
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
          <section>
            <h2>Reported plans</h2>
            {view.reports.length === 0 ? <p className="small muted">No reports in the last {days} days.</p> : (
              <div className="card people" data-testid="reports">
                {view.reports.map((r, i) => (
                  <div key={i} className="person">
                    <span className="grow">{r.plan_id ? <Link href={`/plan?id=${r.plan_id}`}><b>{r.plan_title}</b></Link> : <b>{r.plan_title}</b>}
                      <span className="small muted" style={{ display: "block" }}>Reported by {r.reported_by} · {new Date(r.at).toLocaleDateString("en-GB")} {clock(new Date(r.at).getTime())}</span></span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section>
            <h2>Disputed ratings</h2>
            {view.disputes.length === 0 ? <p className="small muted">Nobody contested a &quot;didn&apos;t come&quot; in the last {days} days.</p> : (
              <div className="card people" data-testid="disputes">
                {view.disputes.map((d, i) => (
                  <div key={i} className="person">
                    <span className="grow">{d.plan_id ? <Link href={`/plan?id=${d.plan_id}`}><b>{d.plan_title}</b></Link> : <b>{d.plan_title}</b>}
                      <span className="small muted" style={{ display: "block" }}>{d.person} says they were there · {new Date(d.at).toLocaleDateString("en-GB")} {clock(new Date(d.at).getTime())}</span></span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section>
            <h2>Raters to check</h2>
            <p className="small muted">&quot;Didn&apos;t come&quot; votes about people who checked in or met the rater. From 3, that person&apos;s &quot;didn&apos;t come&quot; stops counting.</p>
            {view.flags.length === 0 ? <p className="small muted">Nobody yet.</p> : (
              <div className="card people" data-testid="rater-flags">
                {view.flags.map((f) => (
                  <div key={f.rater} className="row-between"><span>{f.rater}</span><span className="small">{f.against_evidence} against evidence{f.flagged ? " · not counted" : ""}</span></div>
                ))}
              </div>
            )}
          </section>
          <p className="small muted">Demo people never count. Events are stored in the database (events table) as people use the app.</p>
        </>
      )}
    </div>
  );
}
