"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, ViewTransition } from "react";
import dynamic from "next/dynamic";
import { useDB } from "@/lib/useDB";
import {
  attendees, blockUser, cancelHostedPlan, cancelPlan, checkIn, checkInState, CHECKIN_OPENS_MIN, hasCheckedIn, isAttending, isCompletedFor, myPartDone,
  joinPlan, jumpToStart, LATE_CANCEL_MIN, me, refresh, myJoin, myRatingsFor, now, planById, REMOTE, showUpCount, spotsLeft, toRate, track, userById,
} from "@/lib/store";
import { Avatar, DemoTag, Empty, TrustChip } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { appleDirectionsUrl, directionsUrl, distanceKm, formatDistance, useMyPosition } from "@/lib/location";
import { useDemoTools } from "@/lib/demo";
import { useChatSeen } from "@/lib/chatSeen";
import { showToast } from "@/lib/toast";
import { photoCredit, photoSrc } from "@/lib/photos";
import { CodeEntry, HostCode, StartPlanButton } from "@/components/PlanCode";
import { team } from "@/lib/remote";
import type { Plan } from "@/lib/types";

const PlanMap = dynamic(() => import("@/components/PlanMap").then((m) => m.PlanMap), { ssr: false, loading: () => <div className="skel" style={{ height: 170 }} /> });

// "Add to calendar": a Google Calendar event the person saves themselves (no reminder is promised by MOVE!).
function calendarUrl(plan: Plan) {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const q = new URLSearchParams({
    action: "TEMPLATE", text: `${plan.title} (MOVE!)`, dates: `${fmt(plan.startsAt)}/${fmt(plan.startsAt + 2 * 3600_000)}`,
    location: `${plan.place}, ${plan.area}, Barcelona`, details: `Plan on MOVE!: ${window.location.href}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

function PlanDetail() {
  const id = useSearchParams().get("id") ?? "";
  const db = useDB();
  const viewed = useRef(false);
  const where = useMyPosition();
  const demoTools = useDemoTools();
  const seen = useChatSeen();
  useEffect(() => { if (db && id && !viewed.current) { viewed.current = true; track("view_plan", { planId: id }); } }, [db, id]);
  if (!db) return null;
  const plan = planById(db, id);
  if (!plan) return (
    <div className="stack">
      <h1>This plan isn&apos;t here</h1>
      <Empty>It may have ended, or the link is wrong.<br /><Link href="/" style={{ color: "var(--coral-text)", fontWeight: 600 }}>See plans starting soon</Link></Empty>
    </div>
  );

  const t = now(db);
  const host = userById(db, plan.hostId)!;
  const hc = showUpCount(db, host.id);
  const people = attendees(db, plan);
  const left = spotsLeft(db, plan);
  const iAmHost = plan.hostId === db.me;
  const attending = isAttending(db, plan, db.me);
  const join = myJoin(db, plan.id);
  const ci = checkInState(db, plan);
  const checked = db.me ? hasCheckedIn(db, plan, db.me) : false;
  const rated = myRatingsFor(db, plan.id).length > 0;
  const rateNext = REMOTE ? toRate(db, plan) : []; // live: people who checked in that you haven't rated
  const completed = db.me ? isCompletedFor(db, plan.id, db.me) && rateNext.length === 0 : false;
  const partDone = !completed && db.me ? myPartDone(db, plan.id, db.me) : false;
  const lateIfCancelNow = plan.startsAt - t < LATE_CANCEL_MIN * 60_000;
  const unread = (db.lastMessage?.[plan.id] ?? 0) > (seen[plan.id] ?? 0);
  const opensAt = clock(plan.startsAt - CHECKIN_OPENS_MIN * 60_000);

  function leave() {
    const msg = lateIfCancelNow
      ? "Leave this plan? It starts in under 2 hours, so this counts as a late cancel: half a show-up on your score."
      : "Leave this plan? It starts in more than 2 hours, so your score isn't affected.";
    if (confirm(msg)) { cancelPlan(plan!.id); showToast("You left the plan"); }
  }
  const cancelled = !!plan.cancelledAt;
  function cancelAsHost() {
    const msg = lateIfCancelNow
      ? "Cancel this plan? It starts in under 2 hours, so this counts as a late cancel on your record: half a show-up on your score. Everyone who joined will see it's cancelled."
      : "Cancel this plan? It starts in more than 2 hours, so your score isn't affected. Everyone who joined will see it's cancelled.";
    if (confirm(msg)) { void cancelHostedPlan(plan!.id); showToast("Plan cancelled"); }
  }
  // The MOVE! team can cancel any plan (e.g. after a report). It isn't counted against the host.
  async function cancelAsTeam() {
    if (!confirm("Cancel this plan for everyone as the MOVE! team? The host isn't penalised, and the chat says the team cancelled it.")) return;
    try { await team.cancelPlan(plan!.id); showToast("Plan cancelled"); void refresh(); }
    catch (e) { showToast(`Couldn't cancel: ${e instanceof Error ? e.message : "try again"}`); }
  }
  function block(userId: string, name: string) {
    if (!confirm(`Block ${name}? You won't see each other's plans or chat messages, and neither of you can join the other's plans. ${name} isn't told. You can unblock in Profile.`)) return;
    void blockUser(userId);
    showToast(`${name} is blocked.`);
  }
  function report() {
    if (!confirm("Report this plan to the MOVE! team? They'll see the plan and that you reported it.")) return;
    track("report", { planId: plan!.id });
    showToast("Reported. The team will review this plan.");
  }
  // Shares this one plan: its name, time and place, and a clean link to it (no testing-tools or other settings in it).
  async function share() {
    const url = `${window.location.origin}${window.location.pathname}?id=${encodeURIComponent(plan!.id)}`;
    const text = `${plan!.title}, ${clock(plan!.startsAt)} at ${plan!.place}`;
    track("share_plan", { planId: plan!.id });
    if (navigator.share) { try { await navigator.share({ title: plan!.title, text, url }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(`${text}\n${url}`); showToast("Plan link copied. Send it to a friend."); }
  }

  // ---- the one main action, pinned to the bottom ----
  let bar: React.ReactNode;
  if (cancelled) bar = <Link href="/" className="btn ghost" data-testid="cancelled-bar">Find another plan</Link>;
  else if (completed) bar = <Link href="/me" className="btn trust" data-testid="completed">✓ Completed · see my score</Link>;
  else if (partDone) bar = (
    <>
      <div className="hint">You checked in and rated. Nothing more to do here.</div>
      <Link href="/me" className="btn ghost" data-testid="part-done">See my profile</Link>
    </>
  );
  else if (!attending) bar = (
    <>
      <div className="hint">{left === 0 ? "This plan is full" : `${left} spot${left > 1 ? "s" : ""} left · free to join`}</div>
      <button className="btn" disabled={left === 0} data-testid="join" onClick={() => joinPlan(plan.id)}>{left === 0 ? "Plan is full" : "Join plan"}</button>
    </>
  );
  else if (REMOTE && checked && rateNext.length > 0) bar = <Link href={`/rate?id=${plan.id}`} className="btn" data-testid="go-rate">{rated ? `Rate ${rateNext.length} more` : "Rate the group"}</Link>;
  else if (REMOTE && checked) bar = <button className="btn" disabled>{iAmHost ? "Rating opens when someone checks in" : "Checked in"}</button>;
  else if (REMOTE && ci === "open") bar = iAmHost ? <StartPlanButton plan={plan} /> : <CodeEntry plan={plan} />;
  else if (checked && !rated) bar = <Link href={`/rate?id=${plan.id}`} className="btn" data-testid="go-rate">Rate the group</Link>;
  else if (!checked && ci === "open") bar = <button className="btn trust" data-testid="checkin" onClick={() => checkIn(plan.id)}><Icon name="pin" /> I&apos;m here, check in</button>;
  else if (!checked && ci === "early") bar = <button className="btn" disabled>Check-in opens at {opensAt}</button>;
  else bar = <button className="btn" disabled>Check-in closed</button>;

  const credit = photoCredit(plan);
  return (
    <div className="stack">
      <div className="hero-art">
        <ViewTransition name={`plan-photo-${plan.id}`} share="morph" default="none">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          <img src={photoSrc(plan)} alt="" className="photo" />
        </ViewTransition>
        <span className="cat-badge" aria-hidden>{plan.category}</span>
        {credit && <Link href="/credits" className="credit">Photo: {credit.author} · {credit.license}</Link>}
      </div>
      <div>
        {cancelled && <div className="card soft small" data-testid="cancelled-note" style={{ marginBottom: 10 }}><b>{plan.cancelledBy === "team" ? "Cancelled by the MOVE! team." : "Cancelled by the host."}</b> Nobody can join or check in. The group chat stays open.</div>}
        <h1>{plan.title}</h1>
        <div className="facts">
          <span className="with-ic"><Icon name="clock" /> <b>{clock(plan.startsAt)}</b> {relative(plan.startsAt, t)}</span>
          <span className="with-ic"><Icon name="pin" /> {plan.place}, {plan.area}</span>
        </div>
      </div>

      {attending && !cancelled && !completed && !partDone && (
        <div className="card ok status" data-testid="joined">
          <div><b>{iAmHost ? "You're hosting ✓" : "You're in ✓"}</b>
            <span className="small muted">{checked ? " Checked in." : ci === "open" ? (REMOTE ? (iAmHost ? " Start the plan to get the code people check in with." : " Check in with the host's code when you arrive.") : " Check-in is open.") : ` Check-in opens at ${opensAt}, half an hour before.`}</span></div>
          <div className="status-actions">
            <a className="btn ghost sm" href={calendarUrl(plan)} target="_blank" rel="noopener noreferrer" data-testid="calendar"><Icon name="clock" /> Add to calendar</a>
            {REMOTE && <Link className="btn ghost sm" href={`/chat?id=${plan.id}`} data-testid="open-chat">Group chat{unread && <span className="dot" aria-label="new messages" />}</Link>}
          </div>
        </div>
      )}

      {REMOTE && iAmHost && checked && !cancelled && ci !== "closed" && <HostCode db={db} plan={plan} />}

      {plan.lat !== undefined && plan.lng !== undefined && (
        <section className="stack-sm">
          <h2 style={{ marginTop: 4 }}>Where you meet</h2>
          <PlanMap pins={[{ plan, label: plan.place }]} me={where.pos} height={170} interactive={false} />
          <p className="small muted">{where.pos ? `${formatDistance(distanceKm(where.pos, [plan.lat, plan.lng]))}. ` : ""}Walking directions in:</p>
          <div className="maps-row">
            <a className="btn ghost sm" href={appleDirectionsUrl(plan.lat, plan.lng)} target="_blank" rel="noopener noreferrer" data-testid="directions-apple"><Icon name="pin" /> Apple Maps</a>
            <a className="btn ghost sm" href={directionsUrl(plan.lat, plan.lng)} target="_blank" rel="noopener noreferrer" data-testid="directions"><Icon name="pin" /> Google Maps</a>
          </div>
        </section>
      )}

      <section>
        <h2>Who&apos;s going · {people.length} of {plan.spots}</h2>
        <div className="card people">
          {people.map((u) => {
            const isHost = u.id === plan.hostId;
            return (
              <div key={u.id} className={`person ${isHost ? "host-row" : ""}`}>
                <Avatar user={u} size={isHost ? 46 : 38} />
                <span className="grow">
                  <b>{u.id === db.me ? "You" : u.name}</b>{u.demo && <DemoTag />}{isHost ? <span className="muted small"> · host</span> : null}
                  {isHost && <span className="small muted" style={{ display: "block" }}>
                    {hc.total === 0 ? "New host, no plans yet" : <>Showed up to <b style={{ color: "var(--text)" }}>{hc.shows} of {hc.total}</b> plans</>}
                  </span>}
                </span>
                <TrustChip db={db} userId={u.id} />
                {REMOTE && u.id !== db.me && (db.blocked?.includes(u.id)
                  ? <span className="note">Blocked</span>
                  : <button className="linkbtn block-btn" onClick={() => block(u.id, u.name)} data-testid={`block-${u.id}`} aria-label={`Block ${u.name}`}>Block</button>)}
              </div>
            );
          })}
          {left > 0 && <div className="person faint small"><span className="avatar" style={{ width: 38, height: 38, background: "var(--surface-2)", color: "var(--faint)", border: "1.5px dashed var(--border-strong)" }}>+</span>{left} spot{left > 1 ? "s" : ""} open</div>}
        </div>
        <p className="note" style={{ marginTop: 8 }}>Everyone here passed the ID check.</p>
      </section>

      <button className="btn ghost sm" onClick={share} data-testid="share"><Icon name="share" /> Share with a friend</button>

      {demoTools && attending && !checked && ci === "early" && (
        <div className="demo">
          <span className="tag">demo</span> Testing now? Skip ahead to the plan&apos;s start:
          <button className="btn ghost sm" style={{ marginTop: 8 }} data-testid="jump" onClick={() => jumpToStart(plan.id)}><Icon name="forward" /> Jump to start time</button>
        </div>
      )}
      <div className="row-between">
        <button className="linkbtn" style={{ margin: 0 }} onClick={report} data-testid="report"><Icon name="flag" /> Report this plan</button>
        {!cancelled && !iAmHost && join?.status === "joined" && ci !== "closed" && !checked && (
          <button className="linkbtn danger" style={{ margin: 0 }} data-testid="cancel" onClick={leave}>Leave plan</button>
        )}
        {!cancelled && iAmHost && !plan.demo && plan.startsAt > t && !checked && (
          <button className="linkbtn danger" style={{ margin: 0 }} data-testid="host-cancel" onClick={cancelAsHost}>Cancel plan</button>
        )}
        {REMOTE && !cancelled && !iAmHost && me(db)?.admin && (
          <button className="linkbtn danger" style={{ margin: 0 }} data-testid="team-cancel" onClick={() => void cancelAsTeam()}>Cancel plan (team)</button>
        )}
      </div>

      <div className="sticky-bar">{bar}</div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><PlanDetail /></Suspense>;
}
