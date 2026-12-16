"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useDB } from "@/lib/useDB";
import { isCompletedFor, planById, scoreOf } from "@/lib/store";
import { Icon } from "@/components/Icon";

// The ending of a plan (peak-end rule): after rating, say clearly what happened and what's next.
function Done() {
  const params = useSearchParams();
  const db = useDB();
  if (!db || !db.me) return null;
  const plan = planById(db, params.get("id") ?? "");
  const before = Number(params.get("before"));
  const now = scoreOf(db, db.me).score;
  const changed = Number.isFinite(before) && before !== now;
  const completed = plan ? isCompletedFor(db, plan.id, db.me) : false;

  return (
    <div className="stack done" data-testid="done">
      <div className="burst teal" aria-hidden><Icon name="check" size={56} /></div>
      <div>
        <h1>{completed ? "Plan completed" : "Ratings sent"}</h1>
        <p className="muted">{plan ? plan.title : "Your plan"}</p>
      </div>
      {changed ? (
        <div className="card ok center">
          <span className="small muted">Your show-up score</span>
          <b className="delta" data-testid="delta" style={{ fontSize: 22 }}>was {before} → now {now} {now > before ? "▲" : "▼"}</b>
        </div>
      ) : (
        <div className="card" data-testid="waiting">
          <b>Waiting for the others</b>
          <p className="small muted" style={{ marginTop: 4 }}>Your score updates when the others in the plan rate too. Then it counts as completed. Ratings stay hidden until both sides have rated.</p>
        </div>
      )}
      <Link href="/" className="btn">Find another plan</Link>
      <Link href={`/me${changed ? `?before=${before}` : ""}`} className="btn ghost" data-testid="see-profile">See my profile</Link>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Done /></Suspense>;
}
