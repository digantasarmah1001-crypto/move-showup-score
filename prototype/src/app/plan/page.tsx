"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, ViewTransition } from "react";
import { useDB } from "@/lib/useDB";
import {
  attendees, cancelPlan, checkIn, checkInState, CHECKIN_OPENS_MIN, hasCheckedIn, isAttending, isCompletedFor,
  joinPlan, jumpToStart, LATE_CANCEL_MIN, myJoin, myRatingsFor, now, planById, scoreOf, showUpCount, spotsLeft, track, userById,
} from "@/lib/store";
import { Avatar, DemoTag, ScoreRing, TrustChip, scoreForDisplay } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { Icon } from "@/components/Icon";
import dynamic from "next/dynamic";
import { directionsUrl, distanceKm, formatDistance, useMyPosition } from "@/lib/location";
import { REMOTE } from "@/lib/store";

const PlanMap = dynamic(() => import("@/components/PlanMap").then((m) => m.PlanMap), { ssr: false, loading: () => <div className="skel" style={{ height: 170 }} /> });
import { showToast } from "@/lib/toast";
import { photoCredit, photoSrc } from "@/lib/photos";

function PlanDetail() {
  const id = useSearchParams().get("id") ?? "";
  const db = useDB();
  const viewed = useRef(false);
  const [justJoined, setJustJoined] = useState(false);
  const where = useMyPosition();
  useEffect(() => { if (db && id && !viewed.current) { viewed.current = true; track("view_plan", { planId: id }); } }, [db, id]);
  if (!db) return null;
  const plan = planById(db, id);
  if (!plan) return <div className="stack"><p>Plan not found.</p><Link href="/" className="accent">Back to tonight</Link></div>;

  const t = now(db);
  const host = userById(db, plan.hostId)!;
  const hostScore = scoreOf(db, host.id);
  const hc = showUpCount(db, host.id);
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

  function doJoin() {
    joinPlan(plan!.id);
    setJustJoined(true);
    showToast(`You're in: ${plan!.title}, ${clock(plan!.startsAt)}`);
  }
  function leave() {
    const msg = lateIfCancelNow
      ? "Leave this plan? It starts in under 2 h, so this counts as a late cancel: half a show-up on your score."
      : "Leave this plan? It starts in more than 2 h, so your score isn't affected.";
    if (confirm(msg)) { cancelPlan(plan!.id); showToast("You left the plan"); }
  }
  async function share() {
    const url = window.location.href;
    const text = `I'm going to ${plan!.title} at ${clock(plan!.startsAt)} (${plan!.place}). Plan on MOVE!: ${url}`;
    track("share_plan", { planId: plan!.id });
    if (navigator.share) { try { await navigator.share({ title: "My MOVE! plan", text, url }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(text); showToast("Plan details copied. Send them to a friend."); }
  }

  // ---- the one main action, pinned to the bottom ----
  let bar: React.ReactNode;
  if (completed) bar = <Link href="/me" className="btn trust" data-testid="completed">✓ Completed · see my score</Link>;
  else if (!attending) bar = (
    <>
      <div className="hint">{left === 0 ? "This plan is full" : `${left} spot${left > 1 ? "s" : ""} left · free to join`}</div>
      <button className="btn" disabled={left === 0} data-testid="join" onClick={doJoin}>{left === 0 ? "Plan is full" : "Join plan"}</button>
    </>
  );
  else if (checked && !rated) bar = <Link href={`/rate?id=${plan.id}`} className="btn" data-testid="go-rate">Rate the group</Link>;
  else if (!checked && ci === "open") bar = <button className="btn trust" data-testid="checkin" onClick={() => checkIn(plan.id)}><Icon name="pin" /> I&apos;m here, check in</button>;
  else if (!checked && ci === "early") bar = (
    <>
      <div className="hint">{iAmHost ? "You're hosting ✓" : "You're in ✓"} · reminder 1 h before</div>
      <button className="btn" disabled>Check-in opens at {clock(plan.startsAt - CHECKIN_OPENS_MIN * 60_000)}</button>
    </>
  );
  else bar = <button className="btn" disabled>Check-in closed</button>;

  return (
    <div className="stack">
      <div className="hero-art">
        <ViewTransition name={`plan-photo-${plan.id}`} share="morph" default="none">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          <img src={photoSrc(plan)} alt="" className="photo" />
        </ViewTransition>
        <span className="chip"><Icon name="clock" /> {relative(plan.startsAt, t)} · {clock(plan.startsAt)}</span>
        <span className="cat-badge" aria-hidden>{plan.category}</span>
        {photoCredit(plan) && <Link href="/credits" className="credit">Photo: {photoCredit(plan).author} · {photoCredit(plan).license}</Link>}
      </div>
      <div>
        <h1>{plan.title}</h1>
        <p className="muted with-ic"><Icon name="pin" /> {plan.place}, {plan.area}</p>
      </div>

      {justJoined && attending && !completed && (
        <div className="card ok celebrate" data-testid="joined">
          <div className="burst"><Icon name="check" size={40} /></div>
          <b>You&apos;re in</b>
          <p className="small muted">We&apos;ll remind you 1 h before. See you at {clock(plan.startsAt)}.</p>
        </div>
      )}
      {!justJoined && attending && !completed && (
        <div className="card ok" data-testid="joined"><b>{iAmHost ? "You're hosting ✓" : "You're in ✓"}</b>
          <p className="small muted">Can&apos;t make it? Leaving more than 2 h before doesn&apos;t affect your score.</p></div>
      )}

      <div className="card host">
        <Avatar user={host} size={52} />
        <div className="grow">
          <div style={{ fontWeight: 800, fontSize: 17 }}>{iAmHost ? "Hosted by you" : `Hosted by ${host.name}`}{host.demo && <DemoTag />} <TrustChip db={db} userId={host.id} /></div>
          <div className="small"><span className="verified">✓ ID verified</span></div>
          <div className="small muted">
            {hc.total === 0 ? "New member: no plans yet" : <>Showed up <b style={{ color: "var(--text)" }}>{hc.shows} of {hc.total}</b> plans · rated {hostScore.bayes.toFixed(1)} ★</>}
          </div>
        </div>
        <ScoreRing score={scoreForDisplay(db, host.id)} size={54} stroke={6} />
      </div>

      {plan.lat !== undefined && plan.lng !== undefined && (
        <section className="stack-sm">
          <h2 style={{ marginTop: 4 }}>Where you meet</h2>
          <PlanMap pins={[{ plan, label: plan.place }]} me={where.pos} height={170} interactive={false} />
          <div className="row-between small">
            <span className="muted">{plan.place}{where.pos ? ` · ${formatDistance(distanceKm(where.pos, [plan.lat, plan.lng]))}` : ""}</span>
            <a className="btn ghost sm" style={{ width: "auto", padding: "8px 14px" }} href={directionsUrl(plan.lat, plan.lng)} target="_blank" rel="noopener noreferrer" data-testid="directions">Directions</a>
          </div>
        </section>
      )}

      {REMOTE && attending && (
        <Link href={`/chat?id=${plan.id}`} className="card row-between" data-testid="open-chat">
          <span className="grow"><b>Group chat</b><br /><span className="small muted">Only the people in this plan can read it</span></span>
          <span aria-hidden style={{ fontSize: 22, color: "var(--faint)" }}>›</span>
        </Link>
      )}

      <section>
        <h2>Who&apos;s going · {people.length} of {plan.spots}</h2>
        <div className="card people">
          {people.map((u) => (
            <div key={u.id} className="person">
              <Avatar user={u} size={38} />
              <span className="grow"><b>{u.id === db.me ? "You" : u.name}</b>{u.demo && <DemoTag />}{u.id === plan.hostId ? <span className="muted small"> · host</span> : null}</span>
              <TrustChip db={db} userId={u.id} />
            </div>
          ))}
          {left > 0 && <div className="person faint small"><span className="avatar" style={{ width: 38, height: 38, background: "var(--surface-2)", color: "var(--faint)", border: "1.5px dashed var(--border-strong)" }}>+</span>{left} spot{left > 1 ? "s" : ""} open</div>}
        </div>
      </section>

      <div className="grid2">
        <button className="btn ghost sm" onClick={share} data-testid="share"><Icon name="share" /> Share</button>
        <button className="btn ghost sm" onClick={() => { track("report", { planId: plan.id }); showToast("Reported. We'll review it (demo)."); }}><Icon name="flag" /> Report</button>
      </div>

      {attending && !checked && ci === "early" && (
        <div className="demo">
          <span className="tag">demo</span> Testing now? Skip ahead to the plan&apos;s start:
          <button className="btn ghost sm" style={{ marginTop: 8 }} data-testid="jump" onClick={() => jumpToStart(plan.id)}><Icon name="forward" /> Jump to start time</button>
        </div>
      )}
      {!iAmHost && join?.status === "joined" && ci !== "closed" && !checked && (
        <button className="linkbtn danger" data-testid="cancel" onClick={leave}>Leave plan</button>
      )}

      <div className="sticky-bar">{bar}</div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><PlanDetail /></Suspense>;
}
