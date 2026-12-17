"use client";
import Link from "next/link";
import { useDB } from "@/lib/useDB";
import { attendees, hasCheckedIn, isCompletedFor, me, myPlans, myRatingsFor, now, REMOTE } from "@/lib/store";
import { AvatarStack, Empty } from "@/components/ui";
import { clock, relative } from "@/lib/format";
import { photoSrc } from "@/lib/photos";
import { useChatSeen } from "@/lib/chatSeen";

// My plans tab: everything I joined or host, upcoming first, then completed. Each has its group chat one tap away.
export default function MyPlans() {
  const db = useDB();
  const seen = useChatSeen();
  if (!db || !me(db)) return null;
  const { upcoming, done, cancelled } = myPlans(db);
  const t = now(db);
  return (
    <div className="stack">
      <h1>My plans</h1>
      <section className="stack-sm">
        <h2>Coming up</h2>
        {upcoming.length === 0 ? (
          <Empty>No plans yet. <Link href="/" style={{ color: "var(--coral-text)", fontWeight: 600 }}>Find one starting soon</Link></Empty>
        ) : upcoming.map((p) => {
          const hosting = p.hostId === db.me;
          const status = hasCheckedIn(db, p, db.me!) ? (myRatingsFor(db, p.id).length ? "Rated" : "Checked in · rate the group") : hosting ? "Hosting" : "You're in ✓";
          const unread = (db.lastMessage?.[p.id] ?? 0) > (seen[p.id] ?? 0);
          return (
            <div key={p.id} className="card myplan">
              <Link href={`/plan?id=${p.id}`} className="open" data-testid={`myplan-${p.id}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
                <img src={photoSrc(p)} alt="" className="thumb" />
                <span className="grow">
                  <b>{p.title}</b>
                  <span className="small muted" style={{ display: "block" }}>{clock(p.startsAt)}, {relative(p.startsAt, t)}, {p.area}</span>
                  <span className="small" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}><AvatarStack users={attendees(db, p)} size={22} /> {status}</span>
                  {unread && <span className="unread">New messages</span>}
                </span>
              </Link>
              {REMOTE && <Link href={`/chat?id=${p.id}`} className="chat-btn" aria-label={`Group chat for ${p.title}${unread ? ", new messages" : ""}`}>Chat{unread && <span className="dot" />}</Link>}
            </div>
          );
        })}
      </section>
      {cancelled.length > 0 && (
        <section className="stack-sm">
          <h2>Cancelled</h2>
          {cancelled.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card soft" data-testid={`cancelled-${p.id}`}>{p.title} <span className="muted small">({p.hostId === db.me ? "you cancelled it" : "cancelled by the host"})</span></Link>)}
        </section>
      )}
      {done.length > 0 && (
        <section className="stack-sm">
          <h2>Completed</h2>
          {done.map((p) => <Link key={p.id} href={`/plan?id=${p.id}`} className="card soft">✓ {p.title} <span className="muted small">{isCompletedFor(db, p.id, db.me!) ? "(rated both ways)" : "(you checked in and rated)"}</span></Link>)}
        </section>
      )}
    </div>
  );
}
