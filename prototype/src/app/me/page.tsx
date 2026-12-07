"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useDB } from "@/lib/useDB";
import { isCompletedFor, me, NORTH_STAR_WINDOW_DAYS, scoreEvents, scoreOf } from "@/lib/store";
import { ScoreBadge } from "@/components/ui";

function MyScore() {
  const db = useDB();
  const params = useSearchParams();
  if (!db) return null;
  const user = me(db);
  if (!user) return null;
  const s = scoreOf(db, user.id);
  const events = scoreEvents(db, user.id);
  const shows = events.filter((e) => e.showedUp).length;
  const received = db.ratings.filter((r) => r.rateeId === user.id && r.stars !== null).map((r) => r.stars as number);
  const avg = received.length ? received.reduce((x, y) => x + y, 0) / received.length : null;
  const before = params.get("before");
  const completed = db.plans.filter((p) => isCompletedFor(db, p.id, user.id));

  return (
    <div className="stack">
      <h1>My show-up score</h1>
      <div className="card center">
        <ScoreBadge score={s.score} label={s.label} size="lg" />
        <div className="big-label" data-testid="my-score">{s.score} · {s.label}</div>
        {before !== null && Number(before) !== s.score && (
          <div className="delta" data-testid="delta">was {before} → now {s.score} {s.score > Number(before) ? "▲" : "▼"}</div>
        )}
        {events.length === 0 && <p className="muted small">New members start at 65. Show up to plans and it grows.</p>}
      </div>

      <div className="grid2">
        <div className="card"><div className="muted small">Showed up</div><b>{shows} of {events.length}</b> plans</div>
        <div className="card"><div className="muted small">Ratings you got</div>{avg === null ? <b>none yet</b> : <><b>{avg.toFixed(1)} ★</b> from {received.length}</>}</div>
        <div className="card"><div className="muted small">Reliability</div><b>{Math.round(s.reliability * 100)}%</b></div>
        <div className="card"><div className="muted small">Completed, last {NORTH_STAR_WINDOW_DAYS} days</div><b data-testid="completed-count">{completed.length}</b> plans</div>
      </div>

      <details className="card">
        <summary>How is it counted?</summary>
        <p className="small muted">70% is showing up and 30% is ratings. Showing up counts 1, cancelling less than 2 h before counts ½, a no-show counts 0.
          Recent plans count more (a plan 30 days ago counts half). Everyone starts in the middle, so one plan can&apos;t make or break you.
          Ratings are averaged with a starting value of 3.5, so a few friends can&apos;t inflate them.</p>
      </details>

      {completed.length > 0 && (
        <section>
          <h2>Completed plans</h2>
          {completed.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card link-row">✓ {p.title}</Link>)}
        </section>
      )}
      <Link href="/" className="btn ghost">Find another plan</Link>
      <Link href="/tester" className="muted small center-text">Tester tools</Link>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><MyScore /></Suspense>;
}
