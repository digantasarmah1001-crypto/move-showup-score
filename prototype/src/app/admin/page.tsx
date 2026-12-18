"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useDB } from "@/lib/useDB";
import { me, northStar, planById, refresh, REMOTE } from "@/lib/store";
import { clock } from "@/lib/format";
import { supabase, team, type Dispute, type Person } from "@/lib/remote";
import { showToast } from "@/lib/toast";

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

export default function Admin() {
  const db = useDB();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<{ rows: Row[]; stars: Stars; reports: Report[]; disputes: Dispute[] } | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const signedIn = !!db?.me;
  // Known from the profile already loaded: no waiting on the server to say "not for you".
  const isTeam = !REMOTE || !!(db && me(db)?.admin);

  useEffect(() => {
    if (!REMOTE || !signedIn || !isTeam) return;
    let live = true;
    Promise.all([supabase!.rpc("admin_funnel", { p_days: days }), supabase!.rpc("admin_north_stars", { p_days: days }), supabase!.rpc("admin_reports", { p_days: days }), supabase!.rpc("admin_disputes", { p_days: days })]).then(([f, n, r, dsp]) => {
      if (!live) return;
      if (f.error || n.error) { setError((f.error ?? n.error)!.message); return; }
      setError(null);
      setData({ rows: (f.data as Row[]).map((x) => ({ ...x, people: Number(x.people), total: Number(x.total) })), stars: (n.data as Stars[])[0], reports: r.error ? [] : (r.data as Report[]),
        disputes: dsp.error ? [] : (dsp.data as Dispute[]) });
    });
    return () => { live = false; };
  }, [days, signedIn, isTeam, reload]);

  async function act(label: string, run: () => Promise<void>, done: string) {
    try { await run(); showToast(done); setReload((n) => n + 1); void refresh(); }
    catch (e) { showToast(`Couldn't ${label}: ${e instanceof Error ? e.message : "try again"}`); }
  }
  const cancelPlan = (planId: string, title: string) => {
    if (confirm(`Cancel "${title}" for everyone? The host isn't penalised, and the chat says the MOVE! team cancelled it.`))
      void act("cancel the plan", () => team.cancelPlan(planId), "Plan cancelled");
  };
  const markThere = (d: Dispute) => {
    if (confirm(`Mark ${d.person} as there at "${d.plan_title}"? The no-show is removed from their score.`))
      void act("mark them as there", () => team.markThere(d.plan_id, d.person_id), `${d.person} is marked as there`);
  };

  if (!db) return null;
  if (!signedIn) return <div className="stack"><h1>Analytics funnel</h1><p className="muted">Sign in with a team account to see this page.</p><Link href="/join" className="btn">Sign in</Link></div>;
  if (!isTeam) return <div className="stack"><h1>Analytics funnel</h1><div className="card"><b>This page is only for the MOVE! team.</b></div><Link href="/" className="btn ghost">Back to plans</Link></div>;

  // Browser-only mode (HW2): the same funnel, counted from this device's events.
  const view = REMOTE ? data : {
    rows: STEPS.map((s) => ({ step: s.key, people: db.events.some((e) => e.name === s.key) ? 1 : 0, total: db.events.filter((e) => e.name === s.key).length })),
    stars: { signups: northStar(db).signups, completed_plans: northStar(db).completedPlans },
    reports: [] as Report[], disputes: [] as Dispute[],
  };

  return (
    <div className="stack">
      <div>
        <h1>Team page</h1>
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
                {view.reports.map((r, i) => {
                  const p = r.plan_id ? planById(db, r.plan_id) : undefined;
                  return (
                    <div key={i} className="person">
                      <span className="grow">{r.plan_id ? <Link href={`/plan?id=${r.plan_id}`}><b>{r.plan_title}</b></Link> : <b>{r.plan_title}</b>}
                        <span className="small muted" style={{ display: "block" }}>Reported by {r.reported_by} · {new Date(r.at).toLocaleDateString("en-GB")} {clock(new Date(r.at).getTime())}</span></span>
                      {REMOTE && r.plan_id && (p?.cancelledAt ? <span className="note">Cancelled</span>
                        : <button className="linkbtn danger" style={{ margin: 0 }} onClick={() => cancelPlan(r.plan_id!, r.plan_title)} data-testid={`team-cancel-${r.plan_id}`}>Cancel plan</button>)}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <section>
            <h2>&quot;That&apos;s not right&quot;</h2>
            <p className="small muted">People marked as not there who say they came. Ask the host, then mark them as there if they did.</p>
            {view.disputes.length === 0 ? <p className="small muted">Nobody in the last {days} days.</p> : (
              <div className="card people" data-testid="disputes">
                {view.disputes.map((d, i) => (
                  <div key={i} className="person">
                    <span className="grow"><Link href={`/plan?id=${d.plan_id}`}><b>{d.plan_title}</b></Link>
                      <span className="small muted" style={{ display: "block" }}>{d.person} says they were there · {new Date(d.at).toLocaleDateString("en-GB")} {clock(new Date(d.at).getTime())}</span></span>
                    {d.fixed ? <span className="note">Marked as there</span>
                      : <button className="linkbtn" style={{ margin: 0 }} onClick={() => markThere(d)} data-testid={`mark-there-${d.person_id}`}>Mark as there</button>}
                  </div>
                ))}
              </div>
            )}
          </section>
          {REMOTE && <People me={db.me!} />}
          <p className="small muted">Events are stored in the database (events table) as people use the app.</p>
        </>
      )}
    </div>
  );
}

// Everyone on MOVE!, with search, and the team's actions on an account.
function People({ me: myId }: { me: string }) {
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => team.people(search.trim()).then((p) => { if (live) { setPeople(p); setFailed(false); } }).catch(() => live && setFailed(true)), 250);
    return () => { live = false; clearTimeout(t); };
  }, [search, reload]);

  async function act(label: string, run: () => Promise<void>, done: string) {
    try { await run(); showToast(done); setReload((n) => n + 1); void refresh(); }
    catch (e) { showToast(`Couldn't ${label}: ${e instanceof Error ? e.message : "try again"}`); }
  }
  const suspend = (p: Person) => {
    const msg = p.suspended
      ? `Unsuspend ${p.name}? They can post, join, chat and rate again.`
      : `Suspend ${p.name}? They can't post, join, chat or rate. Plans they host that haven't started are cancelled, and they leave plans they joined. Nobody is penalised for that.`;
    if (confirm(msg)) void act(p.suspended ? "unsuspend" : "suspend", () => team.suspend(p.id, !p.suspended), p.suspended ? `${p.name} is unsuspended` : `${p.name} is suspended`);
  };
  const remove = (p: Person) => {
    const typed = prompt(`Delete ${p.name}'s account for good? Their profile, photos, plans, ratings and messages are removed. Type DELETE to confirm.`);
    if (typed?.trim().toUpperCase() === "DELETE") void act("delete the account", () => team.deletePerson(p.id), `${p.name}'s account is deleted`);
  };

  return (
    <section className="stack-sm">
      <h2>People</h2>
      <input className="search-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or area" aria-label="Search people" data-testid="people-search" />
      {failed && <p className="small muted" role="alert">Couldn&apos;t load people. Check your connection.</p>}
      {!people && !failed && <div className="skel" style={{ height: 120 }} />}
      {people?.length === 0 && <p className="small muted">Nobody matches that.</p>}
      {people && people.length > 0 && (
        <div className="card people" data-testid="people">
          {people.map((p) => (
            <div key={p.id} className="person-admin" data-testid={`person-${p.id}`}>
              <div className="row-between">
                <b>{p.name}{p.is_admin && <span className="muted small"> · team</span>}{p.suspended && <span className="note" style={{ marginLeft: 6 }}>Suspended</span>}</b>
                <span className="small muted">{p.area}</span>
              </div>
              <div className="small muted">Joined {new Date(p.joined).toLocaleDateString("en-GB")} · hosted {p.hosted} · went to {p.attended} · no-shows {p.no_shows} · reports {p.reports}</div>
              {!p.is_admin && p.id !== myId && (
                <div className="row-gap">
                  <button className="linkbtn" style={{ margin: 0 }} onClick={() => suspend(p)} data-testid={`suspend-${p.id}`}>{p.suspended ? "Unsuspend" : "Suspend"}</button>
                  <button className="linkbtn danger" style={{ margin: 0 }} onClick={() => remove(p)} data-testid={`delete-${p.id}`}>Delete account</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
