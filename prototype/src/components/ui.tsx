"use client";
import Link from "next/link";
import { ViewTransition } from "react";
import type { DB, Plan, User } from "@/lib/types";
import {
  attendees, isAttending, isNewMember, joinPlan, now, scoreOf, showUpCount, spotsLeft, undoJoin, userById,
} from "@/lib/store";
import { clock, relative } from "@/lib/format";
import { Icon } from "./Icon";
import { showToast } from "@/lib/toast";
import { formatDistance } from "@/lib/location";
import { photoSrc } from "@/lib/photos";

// Warm, distinct avatar colours (initials stay white: all pass 4.5:1).
const AVATAR_BG = ["#B4452B", "#0F766E", "#6D4C3D", "#B45309", "#1D4ED8", "#BE185D", "#4D7C0F"];
const avatarColor = (u: User) => (u.isMe ? "#1F1A17" : AVATAR_BG[Math.abs(u.hue) % AVATAR_BG.length]);

export function Avatar({ user, size = 36, badge = true }: { user: User; size?: number; badge?: boolean }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, background: avatarColor(user) }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
      {user.photo ? <img src={user.photo} alt="" className="avatar-photo" /> : user.name.slice(0, 1).toUpperCase()}
      {badge && user.verified && size >= 30 && <span className="badge">✓</span>}
    </span>
  );
}

export function AvatarStack({ users, max = 4, size = 26 }: { users: User[]; max?: number; size?: number }) {
  return (
    <span className="avatars">
      {users.slice(0, max).map((u) => <Avatar key={u.id} user={u} size={size} badge={false} />)}
    </span>
  );
}

// Trust in words first: "Trusted" / "Building trust" / "Low show-up", or "New" for fewer than 3 plans.
export function TrustChip({ db, userId }: { db: DB; userId: string }) {
  if (isNewMember(db, userId)) return <span className="trust-chip new">New</span>;
  const s = scoreOf(db, userId);
  const cls = s.score >= 75 ? "trusted" : s.score >= 50 ? "building" : "low";
  return <span className={`trust-chip ${cls}`}>{cls === "trusted" ? "✓ Trusted" : cls === "building" ? "Building trust" : "Shows up less often"}</span>;
}

export function ScoreRing({ score, size = 64, stroke = 7, label }: { score: number | null; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const color = score === null ? "var(--border-strong)" : score >= 75 ? "var(--teal)" : score >= 50 ? "var(--amber)" : "var(--danger)";
  return (
    <span className="ring" style={{ width: size, height: size }} aria-label={label ?? (score === null ? "New member" : `Show-up score ${score}`)}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-2)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`} style={{ transition: "stroke-dasharray .8s ease" }} />
      </svg>
      <span className="val" style={{ fontSize: size * (score === null ? 0.24 : 0.34) }}>{score === null ? "New" : score}</span>
    </span>
  );
}

export function PlanCard({ db, plan, distance }: { db: DB; plan: Plan; distance?: number }) {
  const host = userById(db, plan.hostId)!;
  const people = attendees(db, plan);
  const left = spotsLeft(db, plan);
  const mine = isAttending(db, plan, db.me);
  const hosting = plan.hostId === db.me;
  const c = showUpCount(db, host.id);

  function quickJoin(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    joinPlan(plan.id);
    showToast(`You're in: ${plan.title}, ${clock(plan.startsAt)}`, { label: "Undo", run: () => undoJoin(plan.id) });
  }

  return (
    <Link href={`/plan?id=${plan.id}`} className="plan-card" data-testid={`plan-${plan.id}`}>
      <div className="art">
        <ViewTransition name={`plan-photo-${plan.id}`} share="morph" default="none">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          <img src={photoSrc(plan)} alt="" className="photo" loading="lazy" />
        </ViewTransition>
                <span className="chip left"><Icon name="clock" /> {relative(plan.startsAt, now(db))} · {clock(plan.startsAt)}</span>
        <span className="chip right">{left === 0 ? "Full" : `${left} spot${left > 1 ? "s" : ""} left`}</span>
        <span className="cat-badge" aria-hidden>{plan.category}</span>
      </div>
      <div className="body">
        <div className="grow">
          <div className="title">{plan.title}</div>
          <div className="meta">{plan.area}, {plan.place}{distance !== undefined && <> · <b style={{ color: "var(--text)" }}>{formatDistance(distance)}</b></>}</div>
          <div className="who">
            <AvatarStack users={people} />
            <span>{hosting ? "You're hosting" : <><b style={{ color: "var(--text)" }}>{host.name}</b>{host.demo && <DemoTag />} · {c.total ? `showed up ${c.shows}/${c.total}` : "new host"}</>}</span>
            {!hosting && <TrustChip db={db} userId={host.id} />}
          </div>
        </div>
        {hosting ? null : mine ? (
          <span className="join-quick in" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>In ✓</span>
        ) : (
          <button className="join-quick" onClick={quickJoin} disabled={left === 0} data-testid={`quickjoin-${plan.id}`} aria-label={`Join ${plan.title}`}>
            {left === 0 ? "Full" : "Join"}
          </button>
        )}
      </div>
    </Link>
  );
}

// Demo people and plans are always labelled, so nobody mistakes them for real members.
export function DemoTag() {
  return <span className="tag" style={{ marginLeft: 6 }} title="Demo person, not a real member">demo</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function scoreForDisplay(db: DB, userId: string): number | null {
  return isNewMember(db, userId) ? null : scoreOf(db, userId).score;
}
