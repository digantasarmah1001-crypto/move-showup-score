"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useDB } from "@/lib/useDB";
import { attendees, isAttending, knownCode, planById, REMOTE, track, userById } from "@/lib/store";
import { markChatSeen } from "@/lib/chatSeen";
import { chat, type Message } from "@/lib/remote";
import { Avatar, AvatarStack, DemoTag } from "@/components/ui";
import { clock } from "@/lib/format";
import { clearDraft, useDraft } from "@/lib/draft";

// Group chat for one plan (HW3). New messages arrive instantly; only people in the plan can read or post.
function Chat() {
  const id = useSearchParams().get("id") ?? "";
  const db = useDB();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useDraft(`chat-${id}`, { text: "" });
  const [sending, setSending] = useState(false);
  const [codeBlocked, setCodeBlocked] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const plan = db ? planById(db, id) : undefined;
  const member = !!(db && plan && isAttending(db, plan, db.me));

  useEffect(() => {
    if (!REMOTE || !member) return;
    let live = true;
    const add = (m: Message) => setMessages((list) => {
      const rest = (list ?? []).filter((x) => x.id !== m.id && !(x.pending && x.userId === m.userId && x.body === m.body));
      return [...rest, m].sort((a, b) => a.at - b.at);
    });
    const load = () => chat.list(id).then((list) => { if (live) { setMessages(list); setFailed(false); } }).catch(() => live && setFailed(true));
    void load();
    const stop = chat.subscribe(id, add);
    const poll = setInterval(load, 15_000); // safety net if the live connection drops
    return () => { live = false; stop(); clearInterval(poll); };
  }, [id, member]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages?.length]);
  // Opening the chat, and every message that arrives while it's open, counts as read.
  useEffect(() => { if (member && messages) markChatSeen(id, Math.max(Date.now(), ...messages.map((m) => m.at))); }, [id, member, messages]);

  if (!db) return null;
  if (!plan) return <p>Plan not found.</p>;
  if (!REMOTE) return <div className="stack"><h1>Group chat</h1><p className="muted">Chat needs real accounts, so it isn&apos;t in this demo version.</p></div>;
  if (!member) return (
    <div className="stack">
      <h1>{plan.title}</h1>
      <p className="muted">Join this plan to see its group chat.</p>
      <Link href={`/plan?id=${plan.id}`} className="btn">See the plan</Link>
    </div>
  );

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.text.trim();
    if (!body || sending) return;
    // The plan code proves someone was there, so it's only given in person: never in the chat.
    const code = knownCode(id);
    if (code && new RegExp(code.split("").join("[\\s.\\-]*")).test(body)) { setCodeBlocked(true); return; }
    setCodeBlocked(false);
    const temp: Message = { id: -Date.now(), planId: id, userId: db!.me!, body, at: Date.now(), pending: true };
    setMessages((list) => [...(list ?? []), temp]);
    setDraft({ text: "" });
    setSending(true);
    try {
      const saved = await chat.send(id, body);
      setMessages((list) => [...(list ?? []).filter((m) => m.id !== temp.id && m.id !== saved.id), saved].sort((a, b) => a.at - b.at));
      clearDraft(`chat-${id}`);
      track("chat_message", { planId: id });
    } catch {
      setMessages((list) => (list ?? []).filter((m) => m.id !== temp.id));
      setDraft({ text: body });
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="stack">
      <div>
        <h1>{plan.title}</h1>
        <p className="muted small">{clock(plan.startsAt)} at {plan.place}. Only the people in this plan can read this chat.</p>
        <div className="members" style={{ marginTop: 8 }}><AvatarStack users={attendees(db, plan)} size={24} />
          {attendees(db, plan).map((u) => (u.id === db.me ? "You" : u.name)).join(", ")}</div>
      </div>
      {failed && <div className="card small" role="alert">Can&apos;t reach the chat right now. Check your connection; your message is kept.</div>}
      {messages === null && !failed && <div className="skel" style={{ height: 120 }} />}
      {messages?.length === 0 && <div className="empty">No messages yet. Say hi, and agree on exactly where to meet.</div>}
      <div className="chat" data-testid="chat-list">
        {messages?.map((m) => {
          const mine = m.userId === db.me;
          const who = userById(db, m.userId);
          return (
            <div key={m.id} className={`msg ${mine ? "mine" : ""} ${m.pending ? "pending" : ""}`} data-testid="chat-message">
              {!mine && who && <Avatar user={who} size={30} badge={false} />}
              <div className="bubble">
                {!mine && <div className="who">{who?.name ?? "Someone"}{who?.demo && <DemoTag />}</div>}
                <div>{m.body}</div>
                <div className="when">{m.pending ? "Sending…" : clock(m.at)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="sticky-bar chat-input" onSubmit={send}>
        {codeBlocked && <p className="field-error chat-warn" role="alert" data-testid="code-blocked">Not sent: it has the plan code in it. Share the code only in person, so it shows who was really there.</p>}
        <input value={draft.text} onChange={(e) => { setCodeBlocked(false); setDraft({ text: e.target.value.slice(0, 500) }); }} placeholder="Message the group" aria-label="Message" data-testid="chat-input" />
        <button className="btn sm" type="submit" disabled={!draft.text.trim()} style={{ width: "auto", padding: "10px 18px" }} data-testid="chat-send">Send</button>
      </form>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Chat /></Suspense>;
}
