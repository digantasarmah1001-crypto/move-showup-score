"use client";
import Link from "next/link";
import { useState } from "react";
import dynamic from "next/dynamic";
import { askForPosition, distanceKm, useMyPosition } from "@/lib/location";
import { useDB } from "@/lib/useDB";
import { checkInState, hasCheckedIn, isAttending, me, myPlans, myRatingsFor, now, planById, REMOTE, toRate } from "@/lib/store";
import { useRouter } from "next/navigation";
import { SPOTS } from "@/lib/places";
import { Empty, PlanCard } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { photoSrc } from "@/lib/photos";
import type { Category } from "@/lib/types";
import { useDemoTools } from "@/lib/demo";

// The map only loads in the browser, and only when someone opens it.
const PlanMap = dynamic(() => import("@/components/PlanMap").then((m) => m.PlanMap), { ssr: false, loading: () => <div className="skel" style={{ height: 360 }} /> });

const FILTERS: ("All" | Category)[] = ["All", "Sport", "Drinks", "Walk", "Food", "Culture"];
const WINDOW_H = 3;

// Three ready-made plans for an empty Today, at real public spots in the person's neighbourhood.
function ideas(area: string): { title: string; category: Category; place: string }[] {
  const spots = SPOTS[area] ?? SPOTS.Poblenou;
  return [
    { title: "Sunset walk", category: "Walk", place: spots[0] },
    { title: "Coffee and a chat", category: "Drinks", place: spots[1] },
    { title: "Ping-pong match", category: "Sport", place: spots[2] },
  ];
}

// The title follows the time of day: "Tonight" at 9 in the morning reads wrong.
function greeting(t: number) {
  const h = new Date(t).getHours();
  return h >= 5 && h < 12 ? "This morning" : h >= 12 && h < 18 ? "This afternoon" : "Tonight";
}

export default function Today() {
  const db = useDB();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [view, setView] = useState<"list" | "map">("list");
  const [sort, setSort] = useState<"soonest" | "nearest">("soonest");
  const [picked, setPicked] = useState<string | null>(null);
  const where = useMyPosition();
  const demoTools = useDemoTools();
  const router = useRouter();
  if (!db || !me(db)) return null;
  const t = now(db);
  const upcoming = myPlans(db).upcoming;
  // Zeigarnik, honestly: a plan you joined that has started but isn't finished yet (one clear step, then it's gone).
  // Rating a plan you've been to comes before checking in to the next one.
  const unfinished = upcoming.find((p) => hasCheckedIn(db, p, db.me!) && (REMOTE ? toRate(db, p).length > 0 : myRatingsFor(db, p.id).length === 0))
    ?? upcoming.find((p) => !hasCheckedIn(db, p, db.me!) && checkInState(db, p) === "open");
  const next = upcoming.find((p) => p.id !== unfinished?.id);

  const soon = db.plans
    // Demo plans are only for testing: real users see them only with testing tools on.
    .filter((p) => (demoTools || !p.demo) && !p.cancelledAt && !isAttending(db, p, db.me) && p.startsAt > t - 15 * 60_000 && p.startsAt < t + WINDOW_H * 3600_000)
    .sort((a, b) => a.startsAt - b.startsAt);
  const away = (p: { lat?: number; lng?: number }) => (where.pos && p.lat !== undefined && p.lng !== undefined ? distanceKm(where.pos, [p.lat, p.lng]) : undefined);
  const nearest = sort === "nearest" && !!where.pos;
  const shown = soon.filter((p) => filter === "All" || p.category === filter)
    .sort((a, b) => (nearest ? (away(a) ?? 99) - (away(b) ?? 99) : 0));
  const later = db.plans.filter((p) => (demoTools || !p.demo) && !p.cancelledAt && !isAttending(db, p, db.me) && p.startsAt >= t + WINDOW_H * 3600_000);
  const pickedPlan = picked ? planById(db, picked) : undefined;

  function chooseSort(s: "soonest" | "nearest") {
    setSort(s);
    if (s === "nearest" && where.status !== "on") askForPosition();
  }

  return (
    <div className="stack">
      <div className="today-head">
        <div>
          <h1>{greeting(t)}</h1>
          <p className="muted small">{soon.length === 0 ? `Nothing in Barcelona starts in the next ${WINDOW_H} hours yet` : `${soon.length} ${soon.length === 1 ? "plan" : "plans"} in Barcelona starting in the next ${WINDOW_H} hours`}</p>
        </div>
        <Link href="/new" className="btn sm post-btn" data-testid="post-cta">+ Post</Link>
      </div>

      {unfinished && (() => {
        const checked = hasCheckedIn(db, unfinished, db.me!);
        return (
          <Link href={checked ? `/rate?id=${unfinished.id}` : `/plan?id=${unfinished.id}`} className="card finish row-between" data-testid="finish-plan">
            {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
            <img src={photoSrc(unfinished)} alt="" className="thumb" />
            <span className="grow">
              <b>{checked ? `Rate ${unfinished.title}` : `It's time: check in at ${unfinished.title}`}</b><br />
              <span className="small muted">{checked ? "One step left to complete this plan" : !REMOTE ? "Tap “I'm here” when you arrive" : unfinished.hostId === db.me ? "Start the plan to get the code people check in with" : "Type the host's code when you arrive"}</span>
            </span>
            <span aria-hidden style={{ fontSize: 22 }}>›</span>
          </Link>
        );
      })()}

      {next && (
        <Link href={`/plan?id=${next.id}`} className="card ok row-between" data-testid="next-plan">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          <img src={photoSrc(next)} alt="" className="thumb" />
          <span className="grow">
            <b>Next up: {next.title}</b><br />
            <span className="small muted">{clock(next.startsAt)}, {relative(next.startsAt, t)}</span>
          </span>
          <span aria-hidden style={{ fontSize: 22 }}>›</span>
        </Link>
      )}

      <div className="controls">
        <div className="seg" role="tablist" aria-label="Show plans as">
          <button role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => setView("list")} data-testid="view-list">List</button>
          <button role="tab" aria-selected={view === "map"} className={view === "map" ? "on" : ""} onClick={() => setView("map")} data-testid="view-map">Map</button>
        </div>
        <div className="seg" role="tablist" aria-label="Sort plans">
          <button role="tab" aria-selected={!nearest} className={!nearest ? "on" : ""} onClick={() => chooseSort("soonest")} data-testid="sort-soonest">Soonest</button>
          <button role="tab" aria-selected={nearest} className={nearest ? "on" : ""} onClick={() => chooseSort("nearest")} data-testid="near-me">
            {sort === "nearest" && where.status === "asking" ? "Finding you…" : "Nearest"}
          </button>
        </div>
      </div>
      {sort === "nearest" && (where.status === "denied" || where.status === "unavailable") && (
        <p className="note" role="status">Location is off for this site, so plans stay sorted by start time. You can allow it in your browser settings.</p>
      )}

      {/* Hick's law: filters only when there are enough plans to choose between */}
      {(soon.length >= 4 || filter !== "All") && (
        <div className="chips filters" role="tablist" aria-label="Filter plans">
          {FILTERS.map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} className={`pill ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
      )}

      {view === "map" ? (
        <section className="stack">
          <PlanMap pins={shown.map((p) => ({ plan: p, label: clock(p.startsAt) }))} me={where.pos} height={400} onOpen={setPicked} />
          {pickedPlan ? <PlanCard db={db} plan={pickedPlan} distance={away(pickedPlan)} />
            : <p className="note map-hint">Tap a time on the map to see that plan.</p>}
        </section>
      ) : (
        <section className="stack plan-list">
          {shown.length ? shown.map((p) => <PlanCard key={p.id} db={db} plan={p} distance={away(p)} />) : (
            filter !== "All" && soon.length > 0 ? (
              <Empty>
                <b style={{ color: "var(--text)" }}>No {filter.toLowerCase()} plans in the next {WINDOW_H} hours.</b><br />
                <button className="linkbtn" onClick={() => setFilter("All")}>Show all {soon.length} plans starting soon</button>
              </Empty>
            ) : (
              // Priming: an empty screen reads as "nobody's here". Offer later plans and a one-tap start instead.
              <div className="card start-one" data-testid="empty-today">
                <b style={{ fontSize: 18 }}>Be the first: post a plan</b>
                <p className="small muted">People nearby see it straight away.{later.length > 0 ? ` ${later.length} more ${later.length === 1 ? "plan starts" : "plans start"} later today.` : ""}</p>
                <div className="chips wrap" style={{ marginTop: 10 }}>
                  {ideas(me(db)!.area).map((idea) => (
                    <button key={idea.title} className="pill" data-testid="idea" onClick={() => {
                      window.sessionStorage.setItem("move-draft:new-plan", JSON.stringify({ title: idea.title, category: idea.category, inMin: 60, place: idea.place, area: me(db)!.area, spots: 4 }));
                      router.push("/new");
                    }}>{idea.title}</button>
                  ))}
                </div>
                <Link href="/new" className="btn sm" style={{ marginTop: 12 }}>Post your own plan</Link>
              </div>
            )
          )}
        </section>
      )}
      <p className="faint small center-text"><Link href="/credits" style={{ textDecoration: "underline" }}>Photo credits</Link></p>
    </div>
  );
}
