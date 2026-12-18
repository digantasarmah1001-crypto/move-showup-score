// store.ts: every read and write the screens make goes through here.
// HW3: with Supabase configured (see remote.ts) the data lives in the shared database and every
// action is saved there; the screen updates at once and is corrected if the save fails.
// Without it, the HW2 browser-only mode is used (each tester has their own copy).
import { showUpBreakdown, type ScoreEvent } from "./score";
import { seedDB, refreshDemoPlans } from "./seed";
import { chat, fetchDB, GROUP_RATER, photos, planCode, REMOTE, supabase, write } from "./remote";
import { shrinkImage } from "./image";
import { showToast } from "./toast";
import { locate } from "./location";
import type { Category, DB, Join, Plan, Rating, User } from "./types";

const KEY = "move-proto-v2";
const CLOCK_KEY = "move-clock"; // HW3: the demo clock stays on this device
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const REFRESH_MS = 20_000;      // pick up other people's joins and plans

export const CHECKIN_OPENS_MIN = 30;   // check-in opens 30 min before the start
export const CHECKIN_CLOSES_MIN = 180; // and closes 3 h after it
export const LATE_CANCEL_MIN = 120;    // cancelling under 2 h before counts as a late cancel (half a show)
export const NORTH_STAR_WINDOW_DAYS = 14;
export { REMOTE };

let db: DB | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// ---------- loading ----------
let started = false;
let fetching: Promise<void> | null = null;

// The last data this phone saw, shown at once on the next visit while fresh data loads (no blank wait).
const CACHE_KEY = "move-cache-v1";
function readCache(): DB | null {
  try {
    const c = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? "null") as DB | null;
    return c && c.version === 3 && c.account ? { ...c, clockOffset: 0 } : null;
  } catch { return null; }
}
function writeCache(d: DB) {
  try {
    if (d.account && d.me) window.localStorage.setItem(CACHE_KEY, JSON.stringify(d));
    else window.localStorage.removeItem(CACHE_KEY);
  } catch { /* storage full: just skip the cache */ }
}
export const clearCache = () => { try { window.localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ } };

// Re-reads the database. Several calls in a row share one request.
// A read that started before a save could miss it, so a call during a read queues one more read.
let again = false;
export function refresh(): Promise<void> {
  if (!REMOTE) return Promise.resolve();
  if (fetching) { again = true; return fetching; }
  fetching = fetchDB(0) // the live app always runs on real time
    .then((next) => { db = next; writeCache(db); notify(); })
    .catch(() => {
      if (!db) { db = { version: 3, me: null, users: [], plans: [], joins: [], ratings: [], events: [], clockOffset: 0, account: null }; notify(); }
      showToast("Can't reach MOVE! right now. Check your connection.");
    })
    .finally(() => { fetching = null; if (again) { again = false; void refresh(); } });
  return fetching;
}

function startRemote() {
  if (started) return;
  started = true;
  void refresh();
  supabase!.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") clearCache();
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refresh();
  });
  setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, REFRESH_MS);
  window.addEventListener("focus", () => void refresh());
  // Closing or reloading the page while a save is still on its way asks first.
  window.addEventListener("beforeunload", (e) => { if (savesPending()) e.preventDefault(); });
}

function loadLocal(): DB {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === 2) {
        if (refreshDemoPlans(parsed, Date.now() + parsed.clockOffset)) window.localStorage.setItem(KEY, JSON.stringify(parsed));
        return parsed;
      }
    }
  } catch { /* corrupt data: start fresh */ }
  const fresh = seedDB(Date.now());
  window.localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}

// The current database; null while the first database read is still on its way.
function current(): DB | null {
  if (db) return db;
  if (typeof window === "undefined") return null;
  if (REMOTE) { startRemote(); db = readCache(); return db; }
  db = loadLocal();
  return db;
}

function load(): DB {
  const d = current();
  if (!d) throw new Error("data not loaded yet");
  return d;
}

function save() {
  if (!db || typeof window === "undefined") return;
  if (REMOTE) window.localStorage.setItem(CLOCK_KEY, String(db.clockOffset));
  else window.localStorage.setItem(KEY, JSON.stringify(db));
}

function commit(mutate: (d: DB) => void) {
  const next = structuredClone(load());
  mutate(next);
  db = next;
  save();
  notify();
}

// Saves to the database after the screen has already updated. On failure the screen is put back.
// Saves run one after another, so nothing is sent for a profile that isn't saved yet.
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
export const savesPending = () => pending > 0;
function sync(label: string, ...steps: (() => Promise<unknown>)[]): Promise<boolean> {
  if (!REMOTE) return Promise.resolve(true);
  pending++;
  notify();
  const run = queue.then(async () => {
    try {
      for (const step of steps) await step();
      void refresh();
      return true;
    } catch (e) {
      console.warn(`MOVE! save failed (${label}):`, e);
      const msg = e instanceof Error ? e.message : "";
      showToast(/full/i.test(msg) ? "Sorry, that plan just filled up."
        : /check-in is open/i.test(msg) ? "Check-in opens 30 minutes before the start and closes 3 hours after."
        : /cancelled by the host/i.test(msg) ? "This plan was cancelled by the host."
        : /already started/i.test(msg) ? "This plan has already started, so it can't be cancelled."
        : /suspended/i.test(msg) ? "Your account is suspended, so you can't do this."
        : /checked in/i.test(msg) ? "Only people who checked in with the host's code can rate each other."
        : `Couldn't save: ${label}. Check your connection and try again.`);
      await refresh();
      return false;
    } finally {
      pending--;
      notify();
    }
  });
  queue = run;
  return run;
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => { if (!REMOTE && e.key === KEY) { db = null; listener(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

export function getSnapshot(): DB | null { return current(); }

// ---------- time ----------
export function now(d: DB = load()) { return Date.now() + d.clockOffset; }

// ---------- analytics: stored in the events table, counted on /admin ----------
export function track(name: string, props: Record<string, string | number | boolean> = {}) {
  commit((d) => { d.events.push({ name, at: now(d), props }); });
  if (REMOTE && db?.me) queue = queue.then(() => write.event(name, props)).catch(() => { /* analytics never blocks the user */ });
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

// Live version: who came comes from the host's plan code, so a plan is completed for someone once they checked in
// and rated (the database says so). Browser-only version: they showed up and ratings went both ways.
export function isCompletedFor(d: DB, planId: string, userId: string) {
  if (REMOTE) return d.ratings.some((r) => r.planId === planId && r.raterId === GROUP_RATER && r.rateeId === userId && r.showedUp);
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
    const all = d.ratings.filter((r) => r.planId === plan.id && r.rateeId === userId);
    const group = all.filter((r) => r.raterId === GROUP_RATER);
    const received = group.length ? group : all;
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
    } else if (plan.hostId === userId && plan.cancelledAt && plan.cancelledBy !== "team" && plan.startsAt - plan.cancelledAt < LATE_CANCEL_MIN * MIN) {
      events.push({ daysAgo, showedUp: false, cancelledLate: true, rating: null }); // the host cancelled late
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
// Your part of a plan is done once you checked in and rated the group, whatever the others said about you.
// (Completed, for the score and the North Star, still needs someone in the plan to say you came.)
export function myPartDone(d: DB, planId: string, userId: string) {
  const plan = planById(d, planId);
  return !!plan && hasCheckedIn(d, plan, userId) && d.ratings.some((r) => r.planId === planId && r.raterId === userId)
    && (!REMOTE || toRate(d, plan).length === 0);
}

// Live version: the people who checked in that you haven't rated yet (you can rate only people who checked in).
export function toRate(d: DB, plan: Plan): User[] {
  if (!d.me || !hasCheckedIn(d, plan, d.me)) return [];
  return attendees(d, plan).filter((u) => u.id !== d.me && hasCheckedIn(d, plan, u.id)
    && !d.ratings.some((r) => r.planId === plan.id && r.raterId === d.me && r.rateeId === u.id));
}

export function myPlans(d: DB) {
  if (!d.me) return { upcoming: [] as Plan[], done: [] as Plan[], cancelled: [] as Plan[] };
  const mine = d.plans.filter((p) => isAttending(d, p, d.me));
  const finished = (p: Plan) => (isCompletedFor(d, p.id, d.me!) && toRate(d, p).length === 0) || myPartDone(d, p.id, d.me!);
  const done = mine.filter(finished).sort((a, b) => b.startsAt - a.startsAt);
  const upcoming = mine.filter((p) => !p.cancelledAt && !finished(p) && p.startsAt > now(d) - CHECKIN_CLOSES_MIN * 60_000)
    .sort((a, b) => a.startsAt - b.startsAt);
  const cancelled = mine.filter((p) => !!p.cancelledAt && p.startsAt > now(d) - DAY).sort((a, b) => a.startsAt - b.startsAt);
  return { upcoming, done, cancelled };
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
// Each action updates the screen at once, then saves to the database (HW3) in the background.

export function signUp(name: string, area: string, verified: boolean) {
  const uid = REMOTE ? null : "me";
  return (async () => {
    let id = uid;
    if (REMOTE) {
      const { data } = await supabase!.auth.getSession();
      id = data.session?.user.id ?? null;
      if (!id) { showToast("Please sign in first."); return false; }
    }
    const hue = Math.floor(Math.random() * 360);
    // The profile is saved first: everything else a person does hangs off it.
    if (REMOTE) {
      try { await write.profile(id!, name.trim(), area, verified, hue); }
      catch (e) { console.warn("MOVE! save failed (your profile):", e); showToast("Couldn't save your profile. Check your connection and try again."); return false; }
    }
    commit((d) => {
      d.users = d.users.filter((u) => u.id !== id);
      d.users.push({ id: id!, name: name.trim(), area, verified, hue, history: [], isMe: true });
      d.me = id;
      d.events.push({ name: "signup", at: now(d), props: { area, verified } });
    });
    return sync("your profile", () => write.event("signup", { area, verified }));
  })();
}

export function joinPlan(planId: string, userId?: string) {
  let joined = false;
  commit((d) => {
    const uid = userId ?? d.me;
    const plan = planById(d, planId);
    if (!uid || !plan || isAttending(d, plan, uid) || spotsLeft(d, plan) <= 0) return;
    const existing = d.joins.find((j) => j.planId === planId && j.userId === uid);
    if (existing) { existing.status = "joined"; existing.joinedAt = now(d); delete existing.cancelledAt; }
    else d.joins.push({ planId, userId: uid, status: "joined", joinedAt: now(d) });
    if (!userId) d.events.push({ name: "join_plan", at: now(d), props: { planId } });
    joined = true;
  });
  if (!joined) return Promise.resolve(false);
  const d = load();
  if (userId) return sync("the demo join", () => write.demoJoin(planId, userId));
  return sync("your join", () => write.join(planId, d.me!, now(d)), () => write.event("join_plan", { planId }));
}

// Undo a join within a few seconds of tapping it (toast "Undo"): no score effect.
export function undoJoin(planId: string) {
  commit((d) => {
    d.joins = d.joins.filter((j) => !(j.planId === planId && j.userId === d.me && j.status === "joined"));
    d.events.push({ name: "undo_join", at: now(d), props: { planId } });
  });
  return sync("the undo", () => write.undoJoin(planId, load().me!), () => write.event("undo_join", { planId }));
}

export function cancelPlan(planId: string) {
  let late = false;
  commit((d) => {
    const j = d.joins.find((x) => x.planId === planId && x.userId === d.me);
    const plan = planById(d, planId);
    if (!j || !plan) return;
    j.status = "cancelled"; j.cancelledAt = now(d);
    late = plan.startsAt - now(d) < LATE_CANCEL_MIN * MIN;
    d.events.push({ name: "cancel_plan", at: now(d), props: { planId, late } });
  });
  const d = load();
  return sync("leaving the plan", () => write.cancel(planId, d.me!, now(d)), () => write.event("cancel_plan", { planId, late }));
}

// The host cancels a plan they posted. Under 2 hours before the start it counts as a late cancel on their
// record, like a guest leaving late. Everyone in the plan sees it's cancelled, and the chat says so.
export function cancelHostedPlan(planId: string) {
  let late = false;
  commit((d) => {
    const plan = planById(d, planId);
    if (!plan || plan.hostId !== d.me || plan.cancelledAt) return;
    plan.cancelledAt = now(d);
    late = plan.startsAt - now(d) < LATE_CANCEL_MIN * MIN;
    d.events.push({ name: "host_cancel", at: now(d), props: { planId, late } });
  });
  return sync("cancelling the plan", () => write.cancelHosted(planId), () => write.event("host_cancel", { planId, late }),
    () => chat.send(planId, "I've cancelled this plan. Sorry, everyone.").catch(() => {}));
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `p-${Math.random().toString(36).slice(2, 10)}`);

export function createPlan(input: { title: string; category: Category; place: string; area: string; inMin: number; spots: number; photo?: Blob; pos?: [number, number] }): string {
  const id = newId();
  let plan: Plan | undefined;
  commit((d) => {
    plan = { id, title: input.title.trim(), category: input.category, place: input.place.trim(), area: input.area,
      startsAt: now(d) + input.inMin * MIN, spots: input.spots, hostId: d.me!, createdAt: now(d),
      photo: input.photo ? URL.createObjectURL(input.photo) : undefined }; // shown at once, replaced by the uploaded copy
    d.plans.push(plan);
    d.events.push({ name: "post_plan", at: now(d), props: { category: input.category, inMin: input.inMin } });
  });
  // Where it meets: a suggested spot is known already; a typed one is looked up on the map first.
  void sync("your plan", async () => {
    const [lat, lng] = input.pos ?? await locate(input.place.trim(), input.area); // the host's pin wins
    const photo = input.photo ? await photos.upload(plan!.hostId, input.photo, "plan") : undefined;
    plan = { ...plan!, lat, lng, photo };
    commit((d) => { const p = planById(d, id); if (p) { p.lat = lat; p.lng = lng; p.photo = photo; } });
    await write.plan(plan);
  }, () => write.event("post_plan", { category: input.category, inMin: input.inMin }));
  if (!REMOTE) void (input.pos ? Promise.resolve(input.pos) : locate(input.place.trim(), input.area)).then(([lat, lng]) => commit((d) => { const p = planById(d, id); if (p) { p.lat = lat; p.lng = lng; } }));
  return id;
}

// ---------- the host's plan code (live version) ----------
// Codes this phone has seen, so the chat can stop one being sent there.
const CODES_KEY = "move-plan-codes";
export function knownCode(planId: string): string | undefined {
  try { return (JSON.parse(window.localStorage.getItem(CODES_KEY) ?? "{}") as Record<string, string>)[planId]; } catch { return undefined; }
}
function rememberCode(planId: string, code: string) {
  try {
    const all = JSON.parse(window.localStorage.getItem(CODES_KEY) ?? "{}") as Record<string, string>;
    window.localStorage.setItem(CODES_KEY, JSON.stringify({ ...all, [planId]: code }));
  } catch { /* nothing to remember then */ }
}

const codeError = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  return /hasn't started/i.test(m) ? "The host hasn't started the plan yet. Ask them to tap Start the plan."
    : /too many/i.test(m) ? "Too many wrong codes for this plan. Ask the host to check you in another time."
    : /check-in is open|start the plan from/i.test(m) ? "Check-in is open from 30 minutes before the start until 3 hours after."
    : /cancelled/i.test(m) ? "This plan was cancelled."
    : /suspended/i.test(m) ? "Your account is suspended."
    : "Couldn't reach MOVE! Check your connection and try again.";
};

// The host starts the plan: they're checked in and get the code to show people who arrive.
export async function startPlan(planId: string): Promise<{ code?: string; error?: string }> {
  try {
    const code = await planCode.start(planId);
    rememberCode(planId, code);
    commit((d) => { const p = planById(d, planId); if (p && !p.hostCheckedInAt) p.hostCheckedInAt = now(d); });
    if (REMOTE) void write.event("check_in", { planId }).catch(() => {});
    void refresh();
    return { code };
  } catch (e) { return { error: codeError(e) }; }
}

// A guest types the host's code. Wrong codes count (10 per plan).
export async function checkInWithCode(planId: string, code: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const ok = await planCode.checkIn(planId, code.trim());
    if (!ok) return { ok: false, error: "That's not the code. Check it with the host." };
    rememberCode(planId, code.trim());
    commit((d) => {
      const j = d.joins.find((x) => x.planId === planId && x.userId === d.me);
      if (j) { j.status = "checkedIn"; j.checkedInAt = now(d); }
    });
    void write.event("check_in", { planId }).catch(() => {});
    void refresh();
    return { ok: true };
  } catch (e) { return { ok: false, error: codeError(e) }; }
}

// Browser-only version: "I'm here" checks you in on this phone.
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

// Demo control for testers: move the app clock (on this device only) to just after a plan's start.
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

// Resolves once saved, so the score screen shows the result from the database.
export function submitRatings(planId: string, verdicts: { rateeId: string; showedUp: boolean; stars: number | null }[]) {
  let mine: Rating[] = [];
  commit((d) => {
    const plan = planById(d, planId);
    if (!plan || !d.me) return;
    const t = now(d);
    d.ratings = d.ratings.filter((r) => !(r.planId === planId && r.raterId === d.me));
    mine = verdicts.map((v) => ({ planId, raterId: d.me!, rateeId: v.rateeId, showedUp: v.showedUp,
      stars: v.showedUp ? v.stars : null, createdAt: t }));
    d.ratings.push(...mine);
    // Demo people you marked as there rate you back (real people rate in their own time).
    for (const v of verdicts.filter((x) => x.showedUp && userById(d, x.rateeId)?.demo)) {
      if (!d.ratings.some((r) => r.planId === planId && r.raterId === v.rateeId && r.rateeId === d.me))
        d.ratings.push({ planId, raterId: v.rateeId, rateeId: d.me!, showedUp: true, stars: simulatedStars(v.rateeId, planId), createdAt: t });
    }
    d.events.push({ name: "ratings_submitted", at: t, props: { planId, count: verdicts.length } });
    if (verdicts.some((v) => v.showedUp)) d.events.push({ name: "plan_completed", at: t, props: { planId } });
  });
  const completed = verdicts.some((v) => v.showedUp);
  return sync("your ratings",
    () => write.ratings(mine),
    () => write.event("ratings_submitted", { planId, count: verdicts.length }),
    ...(completed ? [() => write.event("plan_completed", { planId })] : []),
    () => refresh());
}

export function resetClock() {
  commit((d) => { d.clockOffset = 0; });
}

// Tester tools: browser-only mode deletes everything; with the database it signs out instead.
export async function resetAll() {
  if (REMOTE) {
    window.localStorage.removeItem(CLOCK_KEY);
    clearCache();
    db = null;
    await supabase!.auth.signOut();
    await refresh();
    return;
  }
  window.localStorage.removeItem(KEY);
  db = null; load(); notify();
}

// ---------- safety ----------
// Block someone: neither of you sees the other's plans or chat messages, and neither can join the other's plans.
export function blockUser(userId: string) {
  commit((d) => { d.blocked = [...new Set([...(d.blocked ?? []), userId])]; });
  return sync("the block", () => write.block(load().me!, userId));
}
export function unblockUser(userId: string) {
  commit((d) => { d.blocked = (d.blocked ?? []).filter((x) => x !== userId); });
  return sync("the unblock", () => write.unblock(load().me!, userId));
}

// Your profile photo (live version only). Shrunk on the phone first, shown at once, then uploaded.
// null removes it, and the coloured initial comes back.
export async function setMyPhoto(file: Blob | null): Promise<boolean> {
  const id = load().me;
  if (!REMOTE || !id) return false;
  const old = me(load())?.photo;
  const dropOld = async () => { if (old && !old.startsWith("blob:")) await photos.remove(old).catch(() => {}); };
  if (!file) {
    commit((d) => { const u = userById(d, id); if (u) u.photo = undefined; });
    return sync("your photo", () => write.profilePhoto(id, null), dropOld);
  }
  let blob: Blob;
  try { blob = await shrinkImage(file); } catch (e) { showToast(e instanceof Error ? e.message : "Couldn't read that photo."); return false; }
  commit((d) => { const u = userById(d, id); if (u) u.photo = URL.createObjectURL(blob); });
  return sync("your photo", async () => write.profilePhoto(id, await photos.upload(id, blob, "me")), dropOld);
}

// Deletes the account and everything it made, then signs out. Browser-only mode: wipes this browser's copy.
export async function deleteAccount(): Promise<boolean> {
  if (!REMOTE) { await resetAll(); return true; }
  try {
    await write.deleteAccount(load().me!);
  } catch (e) {
    console.warn("MOVE! delete failed:", e);
    showToast("Couldn't delete your account. Check your connection and try again.");
    return false;
  }
  window.localStorage.removeItem(CLOCK_KEY);
  clearCache();
  db = null;
  await supabase!.auth.signOut();
  await refresh();
  return true;
}

// Demo people who can fill up a plan you post (Leo is left out: he rarely shows up).
export const demoPeople = (d: DB) => d.users.filter((u) => u.demo && u.name !== "Leo").map((u) => u.id);
