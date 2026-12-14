// store.ts: every read and write the screens make goes through here.
// HW2: data lives in the browser (localStorage) so each tester has their own copy.
// HW3: swap the load/save functions for a database (e.g. Supabase/Postgres);
// the actions and selectors below stay the same.
import { showUpBreakdown, type ScoreEvent } from "./score";
import { seedDB, PERSONAS, refreshDemoPlans } from "./seed";
import type { Category, DB, Join, Plan, Rating, User } from "./types";

const KEY = "move-proto-v2";
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export const CHECKIN_OPENS_MIN = 30;   // check-in opens 30 min before the start
export const CHECKIN_CLOSES_MIN = 180; // and closes 3 h after it
export const LATE_CANCEL_MIN = 120;    // cancelling under 2 h before counts as a late cancel (half a show)
export const NORTH_STAR_WINDOW_DAYS = 14;

let db: DB | null = null;
const listeners = new Set<() => void>();

function load(): DB {
  if (db) return db;
  if (typeof window === "undefined") throw new Error("store used on the server");
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === 2) {
        db = parsed;
        if (refreshDemoPlans(db, Date.now() + db.clockOffset)) save();
        return db;
      }
    }
  } catch { /* corrupt data: start fresh */ }
  db = seedDB(Date.now());
  save();
  return db;
}

function save() {
  if (db && typeof window !== "undefined") window.localStorage.setItem(KEY, JSON.stringify(db));
}

function commit(mutate: (d: DB) => void) {
  const next = structuredClone(load());
  mutate(next);
  db = next;
  save();
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { db = null; listener(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

export function getSnapshot(): DB { return load(); }

// ---------- time ----------
export function now(d: DB = load()) { return Date.now() + d.clockOffset; }

// ---------- analytics (HW3: send to an analytics service instead) ----------
export function track(name: string, props?: Record<string, string | number | boolean>) {
  commit((d) => { d.events.push({ name, at: now(d), props }); });
}

// ---------- selectors ----------
export const userById = (d: DB, id: string) => d.users.find((u) => u.id === id);
export const me = (d: DB): User | undefined => (d.me ? userById(d, d.me) : undefined);
export const planById = (d: DB, id: string) => d.plans.find((p) => p.id === id);

export function attendees(d: DB, plan: Plan): User[] {
  const ids = [plan.hostId, ...d.joins.filter((j) => j.planId === plan.id && j.status !== "cancelled").map((j) => j.userId)];
  return [...new Set(ids)].map((id) => userById(d, id)).filter(Boolean) as User[];
}

export const spotsLeft = (d: DB, plan: Plan) => Math.max(0, plan.spots - attendees(d, plan).length);
export const myJoin = (d: DB, planId: string): Join | undefined =>
  d.me ? d.joins.find((j) => j.planId === planId && j.userId === d.me) : undefined;
export const isAttending = (d: DB, plan: Plan, userId: string | null) =>
  !!userId && attendees(d, plan).some((u) => u.id === userId);

export function checkInState(d: DB, plan: Plan): "early" | "open" | "closed" {
  const t = now(d);
  if (t < plan.startsAt - CHECKIN_OPENS_MIN * MIN) return "early";
  if (t > plan.startsAt + CHECKIN_CLOSES_MIN * MIN) return "closed";
  return "open";
}

export const hasCheckedIn = (d: DB, plan: Plan, userId: string) =>
  plan.hostId === userId ? !!plan.hostCheckedInAt
    : d.joins.some((j) => j.planId === plan.id && j.userId === userId && j.status === "checkedIn");

export const myRatingsFor = (d: DB, planId: string) => d.ratings.filter((r) => r.planId === planId && r.raterId === d.me);

// A plan is completed for a user when they showed up and ratings went both ways.
export function isCompletedFor(d: DB, planId: string, userId: string) {
  const gave = d.ratings.some((r) => r.planId === planId && r.raterId === userId);
  const gotShow = d.ratings.some((r) => r.planId === planId && r.rateeId === userId && r.showedUp);
  return gave && gotShow;
}

// Turns what happened in the app into score events, on top of the seeded history.
export function scoreEvents(d: DB, userId: string): ScoreEvent[] {
  const user = userById(d, userId);
  const events: ScoreEvent[] = [...(user?.history ?? [])];
  const t = now(d);
  for (const plan of d.plans) {
    const received = d.ratings.filter((r) => r.planId === plan.id && r.rateeId === userId);
    const join = d.joins.find((j) => j.planId === plan.id && j.userId === userId);
    const daysAgo = Math.max(0, (t - plan.startsAt) / DAY);
    if (received.length) {
      const showVotes = received.filter((r) => r.showedUp).length;
      const showedUp = showVotes * 2 >= received.length;
      const stars = received.filter((r) => r.stars !== null).map((r) => r.stars as number);
      const rating = showedUp && stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;
      events.push({ daysAgo, showedUp, cancelledLate: false, rating });
    } else if (join?.status === "cancelled" && join.cancelledAt && plan.startsAt - join.cancelledAt < LATE_CANCEL_MIN * MIN) {
      events.push({ daysAgo, showedUp: false, cancelledLate: true, rating: null });
    }
  }
  return events;
}

export function scoreOf(d: DB, userId: string) { return showUpBreakdown(scoreEvents(d, userId)); }

// Members with fewer than NEW_MEMBER_PLANS plans are shown to others as "New" instead of a number:
// a few plans say little, and a low number would scare people off before they've had a chance.
export const NEW_MEMBER_PLANS = 3;
export const isNewMember = (d: DB, userId: string) => scoreEvents(d, userId).length < NEW_MEMBER_PLANS;

// "Showed up X of Y" in plain words, the first trust signal people read.
export function showUpCount(d: DB, userId: string) {
  const ev = scoreEvents(d, userId);
  return { shows: ev.filter((e) => e.showedUp).length, total: ev.length };
}

// Plans the current user joined or hosts, split into upcoming and done.
export function myPlans(d: DB) {
  if (!d.me) return { upcoming: [] as Plan[], done: [] as Plan[] };
  const mine = d.plans.filter((p) => isAttending(d, p, d.me));
  const done = mine.filter((p) => isCompletedFor(d, p.id, d.me!)).sort((a, b) => b.startsAt - a.startsAt);
  const upcoming = mine.filter((p) => !isCompletedFor(d, p.id, d.me!) && p.startsAt > now(d) - CHECKIN_CLOSES_MIN * 60_000)
    .sort((a, b) => a.startsAt - b.startsAt);
  return { upcoming, done };
}

export function northStar(d: DB) {
  const since = now(d) - NORTH_STAR_WINDOW_DAYS * DAY;
  const completed = new Set<string>();
  for (const r of d.ratings) {
    const plan = planById(d, r.planId);
    if (plan && plan.startsAt >= since && isCompletedFor(d, r.planId, r.raterId)) completed.add(r.planId);
  }
  const signups = d.events.filter((e) => e.name === "signup" && e.at >= since).length;
  return { completedPlans: completed.size, signups };
}

// ---------- actions ----------
export function signUp(name: string, area: string, verified: boolean) {
  const id = "me";
  commit((d) => {
    d.users = d.users.filter((u) => u.id !== id);
    d.users.push({ id, name: name.trim(), area, verified, hue: 70, history: [], isMe: true });
    d.me = id;
    d.events.push({ name: "signup", at: now(d), props: { area, verified } });
  });
}

export function joinPlan(planId: string, userId?: string) {
  commit((d) => {
    const uid = userId ?? d.me;
    const plan = planById(d, planId);
    if (!uid || !plan || isAttending(d, plan, uid) || spotsLeft(d, plan) <= 0) return;
    const existing = d.joins.find((j) => j.planId === planId && j.userId === uid);
    if (existing) { existing.status = "joined"; existing.joinedAt = now(d); delete existing.cancelledAt; }
    else d.joins.push({ planId, userId: uid, status: "joined", joinedAt: now(d) });
    if (!userId) d.events.push({ name: "join_plan", at: now(d), props: { planId } });
  });
}

// Undo a join within a few seconds of tapping it (toast "Undo"): no score effect.
export function undoJoin(planId: string) {
  commit((d) => {
    d.joins = d.joins.filter((j) => !(j.planId === planId && j.userId === d.me && j.status === "joined"));
    d.events.push({ name: "undo_join", at: now(d), props: { planId } });
  });
}

export function cancelPlan(planId: string) {
  commit((d) => {
    const j = d.joins.find((x) => x.planId === planId && x.userId === d.me);
    const plan = planById(d, planId);
    if (!j || !plan) return;
    j.status = "cancelled"; j.cancelledAt = now(d);
    const late = plan.startsAt - now(d) < LATE_CANCEL_MIN * MIN;
    d.events.push({ name: "cancel_plan", at: now(d), props: { planId, late } });
  });
}

export function createPlan(input: { title: string; category: Category; place: string; area: string; inMin: number; spots: number }): string {
  const id = `p-${Math.random().toString(36).slice(2, 8)}`;
  commit((d) => {
    d.plans.push({ id, title: input.title.trim(), category: input.category, place: input.place.trim(), area: input.area,
      startsAt: now(d) + input.inMin * MIN, spots: input.spots, hostId: d.me!, createdAt: now(d) });
    d.events.push({ name: "post_plan", at: now(d), props: { category: input.category, inMin: input.inMin } });
  });
  return id;
}

export function checkIn(planId: string) {
  commit((d) => {
    const plan = planById(d, planId);
    if (!plan || !d.me) return;
    if (plan.hostId === d.me) plan.hostCheckedInAt = now(d);
    else {
      const j = d.joins.find((x) => x.planId === planId && x.userId === d.me);
      if (j) { j.status = "checkedIn"; j.checkedInAt = now(d); }
    }
    d.events.push({ name: "check_in", at: now(d), props: { planId } });
  });
}

// Demo control for testers: move the app clock to just after a plan's start.
export function jumpToStart(planId: string) {
  commit((d) => {
    const plan = planById(d, planId);
    if (!plan) return;
    d.clockOffset = plan.startsAt + 5 * MIN - Date.now();
    d.events.push({ name: "demo_jump_to_start", at: now(d), props: { planId } });
  });
}

// Deterministic "the others rate you back" so a tester sees the whole loop in one sitting.
function simulatedStars(raterId: string, planId: string) {
  let h = 0;
  for (const c of raterId + planId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 3 === 0 ? 4 : 5;
}

export function submitRatings(planId: string, verdicts: { rateeId: string; showedUp: boolean; stars: number | null }[]) {
  commit((d) => {
    const plan = planById(d, planId);
    if (!plan || !d.me) return;
    const t = now(d);
    d.ratings = d.ratings.filter((r) => !(r.planId === planId && r.raterId === d.me));
    const mine: Rating[] = verdicts.map((v) => ({ planId, raterId: d.me!, rateeId: v.rateeId, showedUp: v.showedUp,
      stars: v.showedUp ? v.stars : null, createdAt: t }));
    d.ratings.push(...mine);
    // People you marked as there also rate you (simulated; real users do this in HW3).
    for (const v of verdicts.filter((x) => x.showedUp)) {
      if (!d.ratings.some((r) => r.planId === planId && r.raterId === v.rateeId && r.rateeId === d.me))
        d.ratings.push({ planId, raterId: v.rateeId, rateeId: d.me!, showedUp: true, stars: simulatedStars(v.rateeId, planId), createdAt: t });
    }
    d.events.push({ name: "ratings_submitted", at: t, props: { planId, count: verdicts.length } });
    if (verdicts.some((v) => v.showedUp)) d.events.push({ name: "plan_completed", at: t, props: { planId } });
  });
}

export function resetClock() {
  commit((d) => { d.clockOffset = 0; });
}

export function resetAll() {
  if (typeof window !== "undefined") window.localStorage.removeItem(KEY);
  db = null; load(); listeners.forEach((l) => l());
}

export const SEEDED_PEOPLE = PERSONAS.map((p) => p.id);
