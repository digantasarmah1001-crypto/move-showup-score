"use client";
import Link from "next/link";
import { useState } from "react";
import { useDB } from "@/lib/useDB";
import { isAttending, isCompletedFor, me, now } from "@/lib/store";
import { Empty, PlanCard } from "@/components/ui";
import type { Category } from "@/lib/types";

const FILTERS: ("All" | Category)[] = ["All", "Sport", "Drinks", "Walk", "Food"];
const WINDOW_H = 3;

export default function Tonight() {
  const db = useDB();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  if (!db || !me(db)) return null;
  const t = now(db);

  const mine = db.plans
    .filter((p) => isAttending(db, p, db.me) && !isCompletedFor(db, p.id, db.me!) && p.startsAt > t - 3 * 3600_000)
    .sort((a, b) => a.startsAt - b.startsAt);
  const soon = db.plans
    .filter((p) => !isAttending(db, p, db.me) && p.startsAt > t - 15 * 60_000 && p.startsAt < t + WINDOW_H * 3600_000)
    .filter((p) => filter === "All" || p.category === filter)
    .sort((a, b) => a.startsAt - b.startsAt);

  return (
    <div className="stack">
      {mine.length > 0 && (
        <section>
          <h2>Your plans</h2>
          {mine.map((p) => <PlanCard key={p.id} db={db} plan={p} />)}
        </section>
      )}
      <section>
        <h2>Starting in the next {WINDOW_H} h</h2>
        <div className="chips" role="tablist">
          {FILTERS.map((f) => (
            <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
        {soon.length ? soon.map((p) => <PlanCard key={p.id} db={db} plan={p} />) : (
          <Empty>Nothing here right now. <Link href="/new" className="lime">Post a plan</Link> and others can join.</Empty>
        )}
        <p className="muted small">The number on each card is the host&apos;s show-up score: 70% showing up, 30% ratings, recent plans count more.</p>
      </section>
      <Link href="/new" className="btn ghost" data-testid="post-cta">＋ Post a plan</Link>
    </div>
  );
}
