"use client";
import Link from "next/link";
import type { DB, Plan, User } from "@/lib/types";
import { attendees, isAttending, now, scoreOf, spotsLeft, userById } from "@/lib/store";
import { CATEGORY_ICON, clock, relative } from "@/lib/format";

export function Avatar({ user, size = 34 }: { user: User; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${user.hue} 55% 38%)` }}
      aria-hidden>
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ScoreBadge({ score, label, size = "md" }: { score: number; label?: string; size?: "sm" | "md" | "lg" }) {
  const tone = score >= 75 ? "good" : score >= 50 ? "mid" : "low";
  return (
    <span className={`score score-${size} score-${tone}`} title={label ? `Show-up score ${score} · ${label}` : `Show-up score ${score}`}>
      {score}
    </span>
  );
}

export function PlanCard({ db, plan }: { db: DB; plan: Plan }) {
  const host = userById(db, plan.hostId)!;
  const s = scoreOf(db, host.id);
  const left = spotsLeft(db, plan);
  const going = attendees(db, plan).length;
  const mine = isAttending(db, plan, db.me);
  return (
    <Link href={`/plan?id=${plan.id}`} className="card plan-card" data-testid={`plan-${plan.id}`}>
      <div className="plan-card-main">
        <div className="plan-title">{CATEGORY_ICON[plan.category]} {plan.title}</div>
        <div className="muted">
          {clock(plan.startsAt)} · {relative(plan.startsAt, now(db))} · {plan.area}
        </div>
        <div className="muted small">
          {plan.hostId === db.me ? "You're hosting" : <>host {host.name} · {s.label}</>} · {going}/{plan.spots} going
          {left === 0 && !mine ? " · full" : ""}
          {mine && plan.hostId !== db.me ? <span className="pill-in"> You&apos;re in</span> : null}
        </div>
      </div>
      <ScoreBadge score={s.score} label={s.label} />
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
