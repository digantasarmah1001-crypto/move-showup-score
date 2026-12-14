"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useDB } from "@/lib/useDB";
import { REMOTE, resetAll, isCompletedFor, isNewMember, me, NEW_MEMBER_PLANS, NORTH_STAR_WINDOW_DAYS, scoreEvents, scoreOf, showUpCount } from "@/lib/store";
import { showUpScore, TRUSTED_MIN } from "@/lib/score";
import { Avatar, ScoreRing, TrustChip } from "@/components/ui";

// How many more showed-up, well-rated plans until "Trusted"? Simulated with the real formula.
function plansToTrusted(events: ReturnType<typeof scoreEvents>) {
  const ev = [...events];
  for (let n = 0; n <= 20; n++) {
    if (showUpScore(ev) >= TRUSTED_MIN) return n;
    ev.push({ daysAgo: 0, showedUp: true, cancelledLate: false, rating: 5 });
  }
  return null;
}

function Profile() {
  const db = useDB();
  const params = useSearchParams();
  if (!db) return null;
  const user = me(db);
  if (!user) return null;
  const s = scoreOf(db, user.id);
  const events = scoreEvents(db, user.id);
  const c = showUpCount(db, user.id);
  const received = db.ratings.filter((r) => r.rateeId === user.id && r.stars !== null).map((r) => r.stars as number);
  const avg = received.length ? received.reduce((x, y) => x + y, 0) / received.length : null;
  const before = params.get("before");
  const completed = db.plans.filter((p) => isCompletedFor(db, p.id, user.id));
  const toGo = plansToTrusted(events);
  const progress = Math.min(100, Math.round((s.score / TRUSTED_MIN) * 100));
  const isNew = isNewMember(db, user.id);

  return (
    <div className="stack">
      <div className="card center" style={{ paddingTop: 22 }}>
        <Avatar user={user} size={64} />
        <div><b style={{ fontSize: 20 }}>{user.name}</b> <span className="verified">✓ ID verified</span></div>
        <div className="muted small">{user.area} · Barcelona</div>
        <ScoreRing score={s.score} size={112} stroke={10} />
        <div data-testid="my-score" style={{ fontWeight: 800 }}>{s.score} · {s.label}</div>
        {before !== null && Number(before) !== s.score && (
          <div className="delta" data-testid="delta">was {before} → now {s.score} {s.score > Number(before) ? "▲" : "▼"}</div>
        )}
        <div style={{ width: "100%", marginTop: 6 }}>
          <div className="row-between small"><span className="muted">Trusted at {TRUSTED_MIN}</span>
            <b>{s.score >= TRUSTED_MIN ? "You're Trusted ✓" : toGo ? `${toGo} more plan${toGo > 1 ? "s" : ""} to go` : "keep showing up"}</b></div>
          <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${progress}%` }} /></div>
        </div>
        <p className="small muted">Others see you as <TrustChip db={db} userId={user.id} />{isNew ? ` until you've done ${NEW_MEMBER_PLANS} plans` : ""}</p>
      </div>

      <div className="grid2">
        <div className="card stat"><span className="muted small">Showed up</span><b>{c.shows} of {c.total}</b></div>
        <div className="card stat"><span className="muted small">Ratings you got</span>{avg === null ? <b>none yet</b> : <b>{avg.toFixed(1)} ★ <span className="small muted">({received.length})</span></b>}</div>
        <div className="card stat"><span className="muted small">Reliability</span><b>{Math.round(s.reliability * 100)}%</b></div>
        <div className="card stat"><span className="muted small">Completed · {NORTH_STAR_WINDOW_DAYS} days</span><b data-testid="completed-count">{completed.length}</b></div>
      </div>

      <details className="card">
        <summary>How is my score counted?</summary>
        <p className="small muted">70% is showing up and 30% is ratings. Showing up counts 1, leaving less than 2 h before counts ½, a no-show counts 0.
          Recent plans count more (a plan 30 days ago counts half). Everyone starts in the middle, so one plan can&apos;t make or break you,
          and ratings start from 3.5 so a few friends can&apos;t inflate them.</p>
      </details>

      {completed.length > 0 && (
        <section>
          <h2>Completed plans</h2>
          {completed.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card">✓ {p.title}</Link>)}
        </section>
      )}
      <Link href="/" className="btn ghost">Find another plan</Link>
      {REMOTE && db.account && (
        <div className="center-text small muted">
          Signed in{db.account.email ? ` as ${db.account.email}` : ""}.{" "}
          <button className="linkbtn" style={{ display: "inline", padding: 0 }} onClick={() => void resetAll()} data-testid="sign-out">Sign out</button>
        </div>
      )}
      {user.admin && <Link href="/admin" className="btn ghost" data-testid="admin-link">Analytics funnel</Link>}
      <Link href="/tester" className="faint small center-text">Tester tools</Link>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Profile /></Suspense>;
}
