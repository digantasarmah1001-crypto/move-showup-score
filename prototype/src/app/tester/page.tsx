"use client";
import Link from "next/link";
import { useDB } from "@/lib/useDB";
import { me, northStar, REMOTE, resetAll, resetClock } from "@/lib/store";

// Funnel steps tracked for the user test (HW3: the analytics dashboard).
const FUNNEL = ["signup", "view_plan", "join_plan", "post_plan", "check_in", "ratings_submitted", "plan_completed"];

export default function Tester() {
  const db = useDB();
  if (!db) return null;
  const counts = Object.fromEntries(FUNNEL.map((f) => [f, db.events.filter((e) => e.name === f).length]));
  const ns = northStar(db);
  const first = db.events[0]?.at;
  const last = db.events.at(-1)?.at;

  return (
    <div className="stack">
      <h1>Tester tools</h1>
      {REMOTE && (
        <>
          <p className="muted small">For the person running the test. Data is saved to the shared database; the demo clock is only on this phone.</p>
          <button className="btn ghost" onClick={resetClock}>Set the demo clock back to real time</button>
          {me(db)?.admin && <Link href="/admin" className="btn ghost">Analytics funnel (team only)</Link>}
          <button className="btn ghost" data-testid="reset" onClick={() => void resetAll()}>Sign out for the next tester</button>
          <Link href="/" className="muted small center-text">Back to the app</Link>
        </>
      )}
      {!REMOTE && <>
      <p className="muted small">For the person running the test. Everything here is stored only in this browser.</p>
      <div className="grid2">
        <div className="card"><div className="muted small">North Star 1 · new verified sign-ups (14 d)</div><b>{ns.signups}</b></div>
        <div className="card"><div className="muted small">North Star 2 · completed plans (14 d)</div><b>{ns.completedPlans}</b></div>
      </div>
      <section>
        <h2>Funnel in this session</h2>
        <table className="table">
          <tbody>
            {FUNNEL.map((f) => <tr key={f}><td>{f}</td><td className="num">{counts[f]}</td></tr>)}
          </tbody>
        </table>
        {first && last && <p className="muted small">Session length: {Math.round((last - first) / 60000)} min (app clock)</p>}
      </section>
      <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(JSON.stringify(db.events, null, 2))}>Copy event log</button>
      <button className="btn ghost danger" data-testid="reset" onClick={() => { if (confirm("Delete everything and start a fresh test?")) resetAll(); }}>
        Reset for the next tester
      </button>
      <Link href="/" className="muted small center-text">Back to the app</Link>
      </>}
    </div>
  );
}
