"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useDB } from "@/lib/useDB";
import { deleteAccount, setMyPhoto, track, unblockUser, userById, REMOTE, resetAll, isCompletedFor, isNewMember, me, NEW_MEMBER_PLANS, NORTH_STAR_WINDOW_DAYS, scoreEvents, scoreOf, showUpCount } from "@/lib/store";
import { showUpScore, TRUSTED_MIN } from "@/lib/score";
import { GROUP_RATER } from "@/lib/remote";
import { showToast } from "@/lib/toast";
import { Avatar, ScoreRing, TrustChip } from "@/components/ui";
import { setDemoTools, useDemoTools } from "@/lib/demo";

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
  const demoTools = useDemoTools();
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
  const plansLeft = NEW_MEMBER_PLANS - c.total;

  return (
    <div className="stack">
      <div className="card center" style={{ paddingTop: 22 }}>
        <Avatar user={user} size={72} />
        {REMOTE && (
          <div className="photo-row">
            <label className="linkbtn" style={{ margin: 0, padding: "2px 4px" }}>{user.photo ? "Change photo" : "Add a photo"}
              <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void setMyPhoto(f); }} data-testid="my-photo-input" />
            </label>
            {user.photo && <button type="button" className="linkbtn" style={{ margin: 0, padding: "2px 4px" }} onClick={() => void setMyPhoto(null)} data-testid="remove-photo">Remove</button>}
          </div>
        )}
        <div><b style={{ fontSize: 20 }}>{user.name}</b> <span className="verified">✓ ID verified</span></div>
        <div className="muted small">{user.area} · Barcelona</div>
        <ScoreRing score={s.score} size={112} stroke={10} label={isNew ? `Your starting score ${s.score}, private until your third plan` : undefined} />
        <div data-testid="my-score" style={{ fontWeight: 600 }}>{s.score} · {isNew ? "Your starting score" : s.label}</div>
        {before !== null && Number(before) !== s.score && (
          <div className="delta" data-testid="delta">was {before} → now {s.score} {s.score > Number(before) ? "▲" : "▼"}</div>
        )}
        {/* New members: the number is only theirs to see, so it never contradicts the "New" others see. */}
        {isNew ? (
          <p className="small muted">Only you see this number. Others see you as <TrustChip db={db} userId={user.id} /> until you&apos;ve done {NEW_MEMBER_PLANS} plans: {plansLeft} to go.</p>
        ) : (
          <>
            <div style={{ width: "100%", marginTop: 6 }}>
              <div className="row-between small"><span className="muted">Trusted at {TRUSTED_MIN}</span>
                <b>{s.score >= TRUSTED_MIN ? "You're Trusted ✓" : toGo ? `${toGo} more plan${toGo > 1 ? "s" : ""} to go` : "keep showing up"}</b></div>
              <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${progress}%` }} /></div>
            </div>
            <p className="small muted">Others see you as <TrustChip db={db} userId={user.id} /></p>
          </>
        )}
      </div>

      {REMOTE && db.ratings.filter((r) => r.raterId === GROUP_RATER && r.rateeId === user.id && !r.showedUp).map((r) => {
        const p = db.plans.find((x) => x.id === r.planId);
        const sent = db.events.some((e) => e.name === "dispute" && e.props?.planId === r.planId);
        return p && (
          <div key={r.planId} className="card soft small stack-sm" data-testid="noshow-note">
            <span>You were marked as <b>didn&apos;t come</b> at <b>{p.title}</b>. It counts in your score.</span>
            {sent ? <span className="muted" data-testid="dispute-sent">Sent to the team. They&apos;ll look at it.</span>
              : <button className="linkbtn" style={{ margin: 0, padding: 0, textAlign: "left" }} onClick={() => { track("dispute", { planId: r.planId }); showToast("Sent to the team. They'll look at it."); }} data-testid="dispute">That&apos;s not right</button>}
          </div>
        );
      })}

      {(db.disputes ?? []).map((pid) => {
        const p = db.plans.find((x) => x.id === pid);
        return p && (
          <div key={pid} className="card soft small" data-testid="dispute-note">
            Someone said you didn&apos;t come to <b>{p.title}</b>. You checked in or met them in person, so it doesn&apos;t count against you.
          </div>
        );
      })}

      <div className="grid2">
        <div className="card stat"><span className="muted small">Showed up</span><b>{c.total === 0 ? "No plans yet" : `${c.shows} of ${c.total}`}</b></div>
        <div className="card stat"><span className="muted small">Ratings you got</span>{avg === null ? <b>None yet</b> : <b>{avg.toFixed(1)} ★ <span className="small muted">({received.length})</span></b>}</div>
        <div className="card stat"><span className="muted small">Completed · {NORTH_STAR_WINDOW_DAYS} days</span><b data-testid="completed-count">{completed.length}</b></div>
        <div className="card stat"><span className="muted small">Late cancels</span><b>{events.filter((e) => e.cancelledLate).length}</b></div>
      </div>

      <details className="card">
        <summary>How is my score counted?</summary>
        <p className="small muted">70% is showing up and 30% is ratings. Showing up counts 1, leaving less than 2 hours before counts ½, a no-show counts 0.
          Recent plans count more (a plan 30 days ago counts half). Everyone starts in the middle, so one plan can&apos;t make or break you,
          and ratings start from 3.5 so a few friends can&apos;t inflate them.</p>
      </details>

      {completed.length > 0 && (
        <section>
          <h2>Completed plans</h2>
          {completed.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card">✓ {p.title}</Link>)}
        </section>
      )}
      {user.admin && <Link href="/admin" className="btn ghost" data-testid="admin-link">Analytics funnel</Link>}

      <div className="card switch-row">
        <span><b>Testing tools</b><br /><span className="small muted">For class tests: jump the clock to a plan&apos;s start, and demo people join plans you post.</span></span>
        <button className={`switch ${demoTools ? "on" : ""}`} role="switch" aria-checked={demoTools} aria-label="Testing tools" onClick={() => setDemoTools(!demoTools)} data-testid="demo-switch" />
      </div>
      {demoTools && <Link href="/tester" className="linkbtn" style={{ textAlign: "center" }}>Open tester page</Link>}

      {REMOTE && (db.blocked?.length ?? 0) > 0 && (
        <section className="stack-sm">
          <h2>Blocked people</h2>
          <div className="card people">
            {db.blocked!.map((id) => (
              <div key={id} className="person"><span className="grow"><b>{userById(db, id)?.name ?? "Someone"}</b></span>
                <button className="linkbtn" style={{ margin: 0, padding: 4 }} onClick={() => void unblockUser(id)} data-testid={`unblock-${id}`}>Unblock</button></div>
            ))}
          </div>
        </section>
      )}

      {REMOTE && db.account && (
        <div className="center-text small muted">
          Signed in{db.account.email ? ` as ${db.account.email}` : ""}.{" "}
          <button className="linkbtn" style={{ display: "inline", padding: 0 }} onClick={() => void resetAll()} data-testid="sign-out">Sign out</button>
        </div>
      )}
      {REMOTE && db.account && (
        <button className="linkbtn danger" data-testid="delete-account" onClick={async () => {
          const typed = prompt("Delete your MOVE! account? Your profile, plans, ratings, messages and score are removed for good. Type DELETE to confirm.");
          if (typed?.trim().toUpperCase() !== "DELETE") return;
          await deleteAccount();
        }}>Delete my account</button>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Profile /></Suspense>;
}
