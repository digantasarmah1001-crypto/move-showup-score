"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { clearDraft, useDraft } from "@/lib/draft";
import { Icon } from "@/components/Icon";
import { useDB } from "@/lib/useDB";
import { attendees, hasCheckedIn, planById, scoreOf, submitRatings } from "@/lib/store";
import { REMOTE } from "@/lib/remote";
import { clock } from "@/lib/format";
import { Avatar, DemoTag } from "@/components/ui";

type Verdict = { showedUp: boolean | null; stars: number }; // null = not answered yet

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
  const [sending, setSending] = useState(false);
  const [verdicts, setVerdicts] = useDraft<Record<string, Verdict>>(`rate-${id}`, {});
  if (!db) return null;
  const plan = planById(db, id);
  // Someone who checked in has evidence they were there: ask before marking them as a no-show (live version).
  const sureNoShow = (userId: string, name: string) => {
    if (!REMOTE || !plan || !hasCheckedIn(db, plan, userId)) return true;
    const at = plan.hostId === userId ? plan.hostCheckedInAt : db.joins.find((j) => j.planId === plan.id && j.userId === userId)?.checkedInAt;
    return confirm(`${name} checked in${at ? ` at ${clock(at)}` : ""}. Mark as didn't come anyway? If they did check in, this vote won't count against them.`);
  };
  if (!plan || !db.me) return <p>Plan not found.</p>;
  const others = attendees(db, plan).filter((u) => u.id !== db.me);
  const v = (uid: string): Verdict => verdicts[uid] ?? { showedUp: null, stars: 0 }; // nobody is pre-marked as "came"
  const set = (uid: string, patch: Partial<Verdict>) => setVerdicts((s) => ({ ...s, [uid]: { ...v(uid), ...patch } }));
  const unanswered = others.filter((u) => v(u.id).showedUp === null).length;
  const missing = others.filter((u) => v(u.id).showedUp === true && v(u.id).stars === 0).length;
  const ready = others.length > 0 && unanswered === 0 && missing === 0;

  async function send() {
    const before = scoreOf(db!, db!.me!).score;
    setSending(true);
    const ok = await submitRatings(plan!.id, others.map((u) => ({ rateeId: u.id, showedUp: v(u.id).showedUp === true, stars: v(u.id).showedUp ? v(u.id).stars : null })));
    setSending(false);
    if (!ok) return; // the draft stays, so nothing is lost
    clearDraft(`rate-${plan!.id}`);
    router.replace(`/done?id=${plan!.id}&before=${before}`);
  }

  return (
    <div className="stack">
      <div>
        <h1>How was it?</h1>
        <p className="muted">{plan.title}. Tell us who came and how it went.</p>
      </div>
      <div className="card soft small with-ic"><Icon name="lock" /> <span>Your ratings stay hidden until the others rate you too, so everyone can be honest.</span></div>
      {others.length === 0 && <p className="muted">Nobody else joined this plan, so there is no one to rate.</p>}
      {others.map((u) => (
        <div key={u.id} className="card rate-row" data-testid={`rate-${u.id}`}>
          <div className="person"><Avatar user={u} size={40} /><b className="grow">{u.name}{u.demo && <DemoTag />}</b>{u.id === plan.hostId ? <span className="muted small">host</span> : null}</div>
          <div className="seg2">
            <button type="button" className={`came ${v(u.id).showedUp === true ? "on" : ""}`} aria-pressed={v(u.id).showedUp === true} onClick={() => set(u.id, { showedUp: true })} data-testid={`came-${u.id}`}>{v(u.id).showedUp === true ? "✓ Came" : "Came"}</button>
            <button type="button" className={`no ${v(u.id).showedUp === false ? "on" : ""}`} aria-pressed={v(u.id).showedUp === false} onClick={() => { if (sureNoShow(u.id, u.name)) set(u.id, { showedUp: false }); }} data-testid={`noshow-${u.id}`}>Didn&apos;t come</button>
          </div>
          {v(u.id).showedUp === true && <Stars value={v(u.id).stars} onChange={(n) => set(u.id, { stars: n })} name={u.id} />}
          {v(u.id).showedUp === false && <p className="muted small">A no-show lowers their show-up score, not yours. No stars needed.</p>}
        </div>
      ))}
      <div className="sticky-bar">
        {!ready && others.length > 0 && <div className="hint">{unanswered > 0 ? `Say whether ${unanswered === 1 ? "1 person" : `${unanswered} people`} came` : `Give stars to ${missing} more ${missing === 1 ? "person" : "people"}`}</div>}
        <button className="btn" disabled={!ready || sending} onClick={send} data-testid="send-ratings">{sending ? "Sending…" : "Send"}</button>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><RateForm /></Suspense>;
}
