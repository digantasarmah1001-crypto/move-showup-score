"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { askForPosition, distanceKm, useMyPosition } from "@/lib/location";
import { useDB } from "@/lib/useDB";
import { attendees, isAttending, me, myPlans, now } from "@/lib/store";
import { Empty, PlanCard } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { photoSrc } from "@/lib/photos";
import { Icon } from "@/components/Icon";
import type { Category } from "@/lib/types";

// The map only loads in the browser, and only when someone opens it.
const PlanMap = dynamic(() => import("@/components/PlanMap").then((m) => m.PlanMap), { ssr: false, loading: () => <div className="skel" style={{ height: 360 }} /> });

const FILTERS: ("All" | Category)[] = ["All", "Sport", "Drinks", "Walk", "Food"];
const WINDOW_H = 3;

export default function Tonight() {
  const db = useDB();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [view, setView] = useState<"list" | "map">("list");
  const where = useMyPosition();
  const router = useRouter();
  if (!db || !me(db)) return null;
  const t = now(db);
  const user = me(db)!;
  const next = myPlans(db).upcoming[0];

  const soon = db.plans
    .filter((p) => !isAttending(db, p, db.me) && p.startsAt > t - 15 * 60_000 && p.startsAt < t + WINDOW_H * 3600_000)
    .sort((a, b) => a.startsAt - b.startsAt);
  const away = (p: { lat?: number; lng?: number }) => (where.pos && p.lat !== undefined && p.lng !== undefined ? distanceKm(where.pos, [p.lat, p.lng]) : undefined);
  const shown = soon.filter((p) => filter === "All" || p.category === filter)
    // With your location on, nearest first; otherwise soonest first.
    .sort((a, b) => (where.pos ? (away(a) ?? 99) - (away(b) ?? 99) : 0));
  const later = db.plans.filter((p) => !isAttending(db, p, db.me) && p.startsAt >= t + WINDOW_H * 3600_000).sort((a, b) => a.startsAt - b.startsAt);

  return (
    <div className="stack">
      <div className="hero-panel">
        <h1>Tonight in Barcelona</h1>
        <div className="sub">Plans starting in the next {WINDOW_H} hours.</div>
        <div className="stats">
          <span>{soon.length} plans</span>
          <span>{new Set(soon.flatMap((p) => attendees(db, p).map((u) => u.id))).size} people going</span>
          <span className="with-ic"><Icon name="pin" /> {user.area}</span>
        </div>
      </div>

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

      <div className="row-between">
        <div className="seg" role="tablist" aria-label="Show plans as">
          <button role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => setView("list")} data-testid="view-list">List</button>
          <button role="tab" aria-selected={view === "map"} className={view === "map" ? "on" : ""} onClick={() => setView("map")} data-testid="view-map">Map</button>
        </div>
        {where.status === "on" ? <span className="small muted with-ic"><Icon name="pin" /> Nearest first</span>
          : <button className="linkbtn with-ic" style={{ margin: 0, padding: "8px 0" }} onClick={askForPosition} disabled={where.status === "asking"} data-testid="near-me">
              <Icon name="pin" /> {where.status === "asking" ? "Finding you…" : where.status === "denied" ? "Location is off" : "Near me"}
            </button>}
      </div>
      <div className="chips" role="tablist" aria-label="Filter plans">
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={`pill ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      {view === "map" && (
        <PlanMap pins={shown.map((p) => ({ plan: p, label: clock(p.startsAt) }))} me={where.pos} height={380}
          onOpen={(id) => router.push(`/plan?id=${id}`)} />
      )}
      <section className="stack">
        {shown.length ? shown.map((p) => <PlanCard key={p.id} db={db} plan={p} distance={away(p)} />) : (
          <Empty>
            <b style={{ color: "var(--text)" }}>No {filter === "All" ? "" : filter.toLowerCase() + " "}plans in the next {WINDOW_H} h.</b><br />
            {filter !== "All" && soon.length > 0
              ? <button className="linkbtn" onClick={() => setFilter("All")}>Show all {soon.length} plans starting soon</button>
              : later.length > 0 ? <span>{later.length} later tonight. </span> : null}
            <Link href="/new" style={{ color: "var(--coral-text)", fontWeight: 800 }}>Post one yourself</Link>
          </Empty>
        )}
      </section>
      <p className="faint small center-text"><Link href="/credits" style={{ textDecoration: "underline" }}>Photo credits</Link></p>
    </div>
  );
}
