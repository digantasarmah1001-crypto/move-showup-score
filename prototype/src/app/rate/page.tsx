"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useDB } from "@/lib/useDB";
import { attendees, planById, scoreOf, submitRatings } from "@/lib/store";
import { Avatar } from "@/components/ui";

type Verdict = { showedUp: boolean; stars: number };

function Stars({ value, onChange, name }: { value: number; onChange: (n: number) => void; name: string }) {
  return (
    <div className="stars" role="radiogroup" aria-label={`Rate ${name}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={n <= value ? "on" : ""} onClick={() => onChange(n)} data-testid={`star-${name}-${n}`}>★</button>
      ))}
    </div>
  );
}

function RateForm() {
  const id = useSearchParams().get("id") ?? "";
  const db = useDB();
  const router = useRouter();
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  if (!db) return null;
  const plan = planById(db, id);
  if (!plan || !db.me) return <p>Plan not found.</p>;
  const others = attendees(db, plan).filter((u) => u.id !== db.me);
  const v = (uid: string): Verdict => verdicts[uid] ?? { showedUp: true, stars: 0 };
  const set = (uid: string, patch: Partial<Verdict>) => setVerdicts((s) => ({ ...s, [uid]: { ...v(uid), ...patch } }));
  const ready = others.length > 0 && others.every((u) => !v(u.id).showedUp || v(u.id).stars > 0);

  function send() {
    const before = scoreOf(db!, db!.me!).score;
    submitRatings(plan!.id, others.map((u) => ({ rateeId: u.id, showedUp: v(u.id).showedUp, stars: v(u.id).showedUp ? v(u.id).stars : null })));
    router.replace(`/me?before=${before}&plan=${plan!.id}`);
  }

  return (
    <div className="stack">
      <h1>How was it?</h1>
      <p className="muted">{plan.title}. Mark who showed up and rate them. Only showing up and ratings count; nothing else is shared.</p>
      {others.length === 0 && <p className="muted">Nobody else joined this plan yet, so there is no one to rate.</p>}
      {others.map((u) => (
        <div key={u.id} className="card rate-row" data-testid={`rate-${u.id}`}>
          <div className="row-between">
            <span className="person"><Avatar user={u} /> <b>{u.name}</b>{u.id === plan.hostId ? <span className="muted small"> host</span> : null}</span>
            <div className="seg">
              <button type="button" className={v(u.id).showedUp ? "on" : ""} onClick={() => set(u.id, { showedUp: true })}>Showed up</button>
              <button type="button" className={!v(u.id).showedUp ? "on bad" : ""} onClick={() => set(u.id, { showedUp: false })} data-testid={`noshow-${u.id}`}>No-show</button>
            </div>
          </div>
          {v(u.id).showedUp
            ? <Stars value={v(u.id).stars} onChange={(n) => set(u.id, { stars: n })} name={u.id} />
            : <p className="muted small">No rating for a no-show. It lowers their show-up score, not yours.</p>}
        </div>
      ))}
      <button className="btn" disabled={!ready} onClick={send} data-testid="send-ratings">Send ratings</button>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><RateForm /></Suspense>;
}
