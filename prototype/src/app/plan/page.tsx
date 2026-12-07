"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { useDB } from "@/lib/useDB";
import {
  attendees, cancelPlan, checkIn, checkInState, CHECKIN_OPENS_MIN, hasCheckedIn, isAttending, isCompletedFor,
  joinPlan, jumpToStart, LATE_CANCEL_MIN, myJoin, myRatingsFor, now, planById, scoreEvents, scoreOf, spotsLeft, track, userById,
} from "@/lib/store";
import { Avatar, ScoreBadge } from "@/components/ui";
import { CATEGORY_ICON, clock, relative } from "@/lib/format";

function PlanDetail() {
  const id = useSearchParams().get("id") ?? "";
  const db = useDB();
  const viewed = useRef(false);
  useEffect(() => { if (db && id && !viewed.current) { viewed.current = true; track("view_plan", { planId: id }); } }, [db, id]);
  if (!db) return null;
  const plan = planById(db, id);
  if (!plan) return <div className="stack"><p>Plan not found.</p><Link href="/" className="lime">Back to tonight</Link></div>;

  const t = now(db);
  const host = userById(db, plan.hostId)!;
  const hostScore = scoreOf(db, host.id);
  const hostEvents = scoreEvents(db, host.id);
  const hostShows = hostEvents.filter((e) => e.showedUp).length;
  const people = attendees(db, plan);
  const left = spotsLeft(db, plan);
  const iAmHost = plan.hostId === db.me;
  const attending = isAttending(db, plan, db.me);
  const join = myJoin(db, plan.id);
  const ci = checkInState(db, plan);
  const checked = db.me ? hasCheckedIn(db, plan, db.me) : false;
  const rated = myRatingsFor(db, plan.id).length > 0;
  const completed = db.me ? isCompletedFor(db, plan.id, db.me) : false;
  const lateIfCancelNow = plan.startsAt - t < LATE_CANCEL_MIN * 60_000;

  return (
    <div className="stack">
      <Link href="/" className="muted small">← Tonight</Link>
      <h1 className="h-plan">{CATEGORY_ICON[plan.category]} {plan.title}</h1>
      <div className="card">
        <div>🕢 <b>{clock(plan.startsAt)}</b> · {relative(plan.startsAt, t)}</div>
        <div>📍 {plan.place}, {plan.area}</div>
        <div>👥 {people.length} of {plan.spots} going{left === 0 ? " · full" : ` · ${left} spot${left > 1 ? "s" : ""} left`}</div>
      </div>

      <div className="card host">
        <Avatar user={host} size={44} />
        <div className="grow">
          <div className="muted small">{iAmHost ? "Hosted by you" : "Host"}</div>
          <b>{host.name}</b> · {hostScore.label}
          <div className="muted small">{hostEvents.length === 0 ? "New member · starts at 65" : <>showed up to {hostShows} of {hostEvents.length} plans · rated {hostScore.bayes.toFixed(1)} ★</>}</div>
        </div>
        <ScoreBadge score={hostScore.score} label={hostScore.label} size="lg" />
      </div>

      <section>
        <h2>Who&apos;s going</h2>
        <div className="people">
          {people.map((u) => {
            const s = scoreOf(db, u.id);
            return (
              <div key={u.id} className="person">
                <Avatar user={u} /> <span className="grow">{u.id === db.me ? "You" : u.name}{u.id === plan.hostId ? " (host)" : ""}</span>
                <ScoreBadge score={s.score} size="sm" />
              </div>
            );
          })}
        </div>
      </section>

      {/* ----- actions, by state ----- */}
      {completed ? (
        <div className="card done" data-testid="completed">
          <b>✓ Plan completed</b>
          <p className="muted small">You showed up and ratings went both ways.</p>
          <Link href="/me" className="btn">See my show-up score</Link>
        </div>
      ) : !attending ? (
        <button className="btn" disabled={left === 0} data-testid="join" onClick={() => joinPlan(plan.id)}>
          {left === 0 ? "Plan is full" : "Join plan"}
        </button>
      ) : (
        <div className="stack-sm">
          <div className="card done" data-testid="joined">
            <b>{iAmHost ? "You're hosting ✓" : "You're in ✓"}</b>
            <p className="muted small">Reminder 1 h before. Can&apos;t make it? Cancel more than 2 h before so your score isn&apos;t affected.</p>
          </div>

          {checked && !rated && (
            <Link href={`/rate?id=${plan.id}`} className="btn" data-testid="go-rate">Rate the group</Link>
          )}
          {!checked && ci === "open" && (
            <button className="btn" data-testid="checkin" onClick={() => checkIn(plan.id)}>📍 I&apos;m here: check in</button>
          )}
          {!checked && ci === "early" && (
            <>
              <button className="btn" disabled>📍 Check-in opens at {clock(plan.startsAt - CHECKIN_OPENS_MIN * 60_000)}</button>
              <div className="demo">
                <span className="tag">demo</span> Testing now? Skip ahead in time:
                <button className="btn ghost sm" data-testid="jump" onClick={() => jumpToStart(plan.id)}>⏩ Jump to start time</button>
              </div>
            </>
          )}
          {!iAmHost && join?.status === "joined" && ci !== "closed" && (
            <button className="btn ghost danger" data-testid="cancel"
              onClick={() => { if (!lateIfCancelNow || confirm("Under 2 h to go: this counts as a late cancel and lowers your score a little. Cancel anyway?")) cancelPlan(plan.id); }}>
              Cancel{lateIfCancelNow ? " (late)" : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><PlanDetail /></Suspense>;
}
