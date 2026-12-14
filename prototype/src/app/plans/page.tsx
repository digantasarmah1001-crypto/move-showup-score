"use client";
import Link from "next/link";
import { useDB } from "@/lib/useDB";
import { attendees, hasCheckedIn, me, myPlans, myRatingsFor, now } from "@/lib/store";
import { AvatarStack, Empty } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { photoSrc } from "@/lib/photos";

// My plans tab: everything I joined or host, upcoming first, then completed.
export default function MyPlans() {
  const db = useDB();
  if (!db || !me(db)) return null;
  const { upcoming, done } = myPlans(db);
  const t = now(db);
  return (
    <div className="stack">
      <h1>My plans</h1>
      <section className="stack-sm">
        <h2>Coming up</h2>
        {upcoming.length === 0 ? (
          <Empty>No plans yet. <Link href="/" style={{ color: "var(--coral-text)", fontWeight: 800 }}>Find one tonight</Link></Empty>
        ) : upcoming.map((p) => {
          const hosting = p.hostId === db.me;
          const status = hasCheckedIn(db, p, db.me!) ? (myRatingsFor(db, p.id).length ? "Rated" : "Checked in · rate the group") : hosting ? "Hosting" : "You're in ✓";
          return (
            <Link key={p.id} href={`/plan?id=${p.id}`} className="card row-between" data-testid={`myplan-${p.id}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
              <img src={photoSrc(p)} alt="" className="thumb" />
              <span className="grow">
                <b>{p.title}</b>
                <span className="small muted" style={{ display: "block" }}>{clock(p.startsAt)}, {relative(p.startsAt, t)}, {p.area}</span>
                <span className="small" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}><AvatarStack users={attendees(db, p)} size={22} /> {status}</span>
              </span>
              <span aria-hidden style={{ fontSize: 22, color: "var(--faint)" }}>›</span>
            </Link>
          );
        })}
      </section>
      {done.length > 0 && (
        <section className="stack-sm">
          <h2>Completed</h2>
          {done.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card soft">✓ {p.title} <span className="muted small">(rated both ways)</span></Link>)}
        </section>
      )}
    </div>
  );
}
