// remote.ts: the HW3 database (Supabase). Only store.ts talks to this file.
// Without the two public env vars the app falls back to the HW2 browser-only mode.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Category, DB, Join, Plan, Rating, User } from "./types";
import type { ScoreEvent } from "./score";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const REMOTE = Boolean(url && key);
export const supabase: SupabaseClient | null = REMOTE
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } })
  : null;

const HISTORY_DAYS = 120; // plans older than this no longer move a score much (30-day half-life)
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : undefined);

type ProfileRow = { id: string; name: string; area: string; verified: boolean; hue: number; is_demo: boolean; is_admin: boolean; history: ScoreEvent[]; photo_url: string | null; suspended_at: string | null };
type PlanRow = { id: string; host_id: string; title: string; category: Category; place: string; area: string; starts_at: string; spots: number; image: string | null; host_checked_in_at: string | null; created_at: string; demo_offset_min: number | null; lat: number | null; lng: number | null; photo_url: string | null; cancelled_at: string | null; cancelled_by: "host" | "team" | null };
type JoinRow = { plan_id: string; user_id: string; status: Join["status"]; joined_at: string; cancelled_at: string | null; checked_in_at: string | null };
type RatingRow = { plan_id: string; rater_id: string; ratee_id: string; showed_up: boolean; stars: number | null; created_at: string };
type ScoreRow = { user_id: string; plan_id: string; starts_at: string; showed_up: boolean; stars: number | null };
type EventRow = { name: string; at: string; props: Record<string, string | number | boolean> };

// One "rater" id stands for the group's combined verdict on a person, so nobody sees who gave which stars.
export const GROUP_RATER = "group";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// Reads everything the signed-in person may see and shapes it like the HW2 browser database.
export async function fetchDB(clockOffset: number): Promise<DB> {
  const sb = supabase!;
  const { data: { session } } = await sb.auth.getSession();
  const empty: DB = { version: 3, me: null, users: [], plans: [], joins: [], ratings: [], events: [], clockOffset, account: null };
  if (!session) return empty;
  const uid = session.user.id;
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  const [profiles, plans, joins, mine, scores, events, msgs, blocks] = await Promise.all([
    sb.from("profiles").select("id,name,area,verified,hue,is_demo,is_admin,history,photo_url,suspended_at"),
    sb.from("plans").select("*").gte("starts_at", since),
    sb.from("joins").select("*"),
    sb.from("ratings").select("*").eq("rater_id", uid),
    sb.rpc("score_rows"),
    sb.from("events").select("name,at,props").order("at"),
    // newest messages in the chats you can read (only plans you're in), for "new messages"
    sb.from("messages").select("plan_id,user_id,created_at").neq("user_id", uid).order("created_at", { ascending: false }).limit(300),
    sb.from("blocks").select("blocked_id"),
  ]);
  const lastMessage: Record<string, number> = {};
  for (const m of check<{ plan_id: string; created_at: string }[]>(msgs)) lastMessage[m.plan_id] ??= ms(m.created_at)!;
  const users: User[] = check<ProfileRow[]>(profiles).map((p) => ({
    id: p.id, name: p.name, area: p.area, verified: p.verified, hue: p.hue,
    history: p.is_demo ? p.history : [], isMe: p.id === uid, demo: p.is_demo, admin: p.is_admin, photo: p.photo_url ?? undefined, suspended: !!p.suspended_at,
  }));
  const ratings: Rating[] = [
    ...check<RatingRow[]>(mine).map((r) => ({ planId: r.plan_id, raterId: r.rater_id, rateeId: r.ratee_id, showedUp: r.showed_up, stars: r.stars, createdAt: ms(r.created_at)! })),
    // Who came, from the host's plan code, and the stars the others gave (the database decides when they show).
    ...check<ScoreRow[]>(scores).map((s) => ({ planId: s.plan_id, raterId: GROUP_RATER, rateeId: s.user_id, showedUp: s.showed_up,
      stars: s.stars === null ? null : Number(s.stars), createdAt: ms(s.starts_at)! })),
  ];
  return {
    version: 3,
    me: users.some((u) => u.id === uid) ? uid : null,
    users,
    plans: check<PlanRow[]>(plans).map((p): Plan => ({
      id: p.id, title: p.title, category: p.category, place: p.place, area: p.area, startsAt: ms(p.starts_at)!, spots: p.spots,
      hostId: p.host_id, createdAt: ms(p.created_at)!, hostCheckedInAt: ms(p.host_checked_in_at), image: p.image ?? undefined, photo: p.photo_url ?? undefined, cancelledAt: ms(p.cancelled_at), cancelledBy: p.cancelled_by ?? undefined, demo: p.demo_offset_min !== null, lat: p.lat ?? undefined, lng: p.lng ?? undefined,
    })),
    joins: check<JoinRow[]>(joins).map((j): Join => ({
      planId: j.plan_id, userId: j.user_id, status: j.status, joinedAt: ms(j.joined_at)!, cancelledAt: ms(j.cancelled_at), checkedInAt: ms(j.checked_in_at),
    })),
    ratings,
    events: check<EventRow[]>(events).map((e) => ({ name: e.name, at: ms(e.at)!, props: e.props })),
    clockOffset,
    account: { email: session.user.email ?? null },
    lastMessage,
    blocked: check<{ blocked_id: string }[]>(blocks).map((b) => b.blocked_id),
  };
}

const iso = (t: number) => new Date(t).toISOString();

// ---------- writes: one function per action in store.ts ----------
export const write = {
  async profile(id: string, name: string, area: string, verified: boolean, hue: number) {
    check(await supabase!.from("profiles").upsert({ id, name, area, verified, hue, adult: true }));
  },
  async block(blockerId: string, blockedId: string) {
    check(await supabase!.from("blocks").upsert({ blocker_id: blockerId, blocked_id: blockedId }));
  },
  async unblock(blockerId: string, blockedId: string) {
    check(await supabase!.from("blocks").delete().eq("blocker_id", blockerId).eq("blocked_id", blockedId));
  },
  async profilePhoto(id: string, url: string | null) {
    check(await supabase!.from("profiles").update({ photo_url: url }).eq("id", id));
  },
  async deleteAccount(id: string) {
    await photos.removeAll(id).catch(() => {}); // photos first: the folder is only theirs while the account exists
    check(await supabase!.rpc("delete_my_account"));
  },
  async event(name: string, props: Record<string, string | number | boolean> = {}) {
    check(await supabase!.from("events").insert({ name, props }));
  },
  async join(planId: string, userId: string, at: number) {
    check(await supabase!.from("joins").upsert({ plan_id: planId, user_id: userId, status: "joined", joined_at: iso(at), cancelled_at: null }));
  },
  async demoJoin(planId: string, personId: string) {
    check(await supabase!.rpc("demo_join", { p_plan: planId, p_person: personId }));
  },
  async undoJoin(planId: string, userId: string) {
    check(await supabase!.from("joins").delete().eq("plan_id", planId).eq("user_id", userId));
  },
  async cancel(planId: string, userId: string, at: number) {
    check(await supabase!.from("joins").update({ status: "cancelled", cancelled_at: iso(at) }).eq("plan_id", planId).eq("user_id", userId));
  },
  async plan(p: Plan) {
    check(await supabase!.from("plans").insert({ id: p.id, host_id: p.hostId, title: p.title, category: p.category, place: p.place,
      area: p.area, starts_at: iso(p.startsAt), spots: p.spots, image: p.image ?? null, photo_url: p.photo ?? null, lat: p.lat ?? null, lng: p.lng ?? null }));
  },
  // The host cancels their plan; the database stamps the time and refuses joins and check-ins from then on.
  async cancelHosted(planId: string) {
    check(await supabase!.rpc("cancel_my_plan", { p_plan: planId }));
  },
  async ratings(rows: Rating[]) {
    check(await supabase!.from("ratings").upsert(rows.map((r) => ({ plan_id: r.planId, rater_id: r.raterId, ratee_id: r.rateeId, showed_up: r.showedUp, stars: r.stars }))));
  },
};

// ---------- sign-in ----------
// Where sign-in links return to (the app may live under a sub-path, e.g. on GitHub Pages).
const joinUrl = () => `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/join/`;

// Which sign-in methods are switched on in Supabase (so the app never offers one that fails).
export async function signInMethods(): Promise<{ google: boolean; email: boolean }> {
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key! } });
    const s = (await res.json()) as { external?: Record<string, boolean> };
    return { google: !!s.external?.google, email: s.external?.email !== false };
  } catch { return { google: true, email: true }; } // couldn't check: keep offering it
}

export const auth = {
  google: () => supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: joinUrl() } }),
  signUp: (email: string, password: string) => supabase!.auth.signUp({ email, password, options: { emailRedirectTo: joinUrl() } }),
  signIn: (email: string, password: string) => supabase!.auth.signInWithPassword({ email, password }),
  signOut: () => supabase!.auth.signOut(),
  // Sends a link that brings the person back here to choose a new password.
  resetPassword: (email: string) => supabase!.auth.resetPasswordForEmail(email, { redirectTo: joinUrl() }),
  newPassword: (password: string) => supabase!.auth.updateUser({ password }),
};

// After opening a password-reset link, the app asks for a new password before anything else.
const RECOVERY_KEY = "move-password-recovery";
const recoveryListeners = new Set<() => void>();
export const recovery = {
  active: () => typeof window !== "undefined" && window.sessionStorage.getItem(RECOVERY_KEY) === "1",
  set(on: boolean) { if (on) window.sessionStorage.setItem(RECOVERY_KEY, "1"); else window.sessionStorage.removeItem(RECOVERY_KEY); recoveryListeners.forEach((l) => l()); },
  subscribe(l: () => void) { recoveryListeners.add(l); return () => { recoveryListeners.delete(l); }; },
};
if (supabase && typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") recovery.set(true); });
}

// ---------- group chat: one per plan, readable only by the people in it ----------
export type Message = { id: number; planId: string; userId: string; body: string; at: number; pending?: boolean };
type MessageRow = { id: number; plan_id: string; user_id: string; body: string; created_at: string };
const toMessage = (m: MessageRow): Message => ({ id: m.id, planId: m.plan_id, userId: m.user_id, body: m.body, at: ms(m.created_at)! });

export const chat = {
  async list(planId: string): Promise<Message[]> {
    return check<MessageRow[]>(await supabase!.from("messages").select("*").eq("plan_id", planId).order("created_at").limit(300)).map(toMessage);
  },
  async send(planId: string, body: string): Promise<Message> {
    return toMessage(check<MessageRow>(await supabase!.from("messages").insert({ plan_id: planId, body }).select().single()));
  },
  // New messages arrive the moment they're posted (Supabase Realtime). Returns a function that stops listening.
  subscribe(planId: string, onMessage: (m: Message) => void) {
    const channel = supabase!.channel(`chat-${planId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `plan_id=eq.${planId}` },
        (payload) => onMessage(toMessage(payload.new as MessageRow)))
      .subscribe();
    return () => { void supabase!.removeChannel(channel); };
  },
};

// ---------- photos (Supabase Storage, bucket "photos", one folder per person) ----------
export const photos = {
  async upload(userId: string, blob: Blob, kind: "me" | "plan"): Promise<string> {
    const path = `${userId}/${kind}-${Date.now().toString(36)}.jpg`;
    check(await supabase!.storage.from("photos").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" }));
    return supabase!.storage.from("photos").getPublicUrl(path).data.publicUrl;
  },
  async remove(url: string) {
    const path = url.split("/storage/v1/object/public/photos/")[1];
    if (path) await supabase!.storage.from("photos").remove([path]);
  },
  async removeAll(userId: string) {
    const { data } = await supabase!.storage.from("photos").list(userId, { limit: 1000 });
    if (data?.length) await supabase!.storage.from("photos").remove(data.map((f) => `${userId}/${f.name}`));
  },
};

// ---------- the host's plan code: guests check in by typing it ----------
export const planCode = {
  // The host starts the plan: checks them in and gives the code (the same one every time).
  async start(planId: string): Promise<string> {
    return check<string>(await supabase!.rpc("start_plan", { p_plan: planId }));
  },
  // True: checked in. False: wrong code.
  async checkIn(planId: string, code: string): Promise<boolean> {
    return check<boolean>(await supabase!.rpc("check_in_with_code", { p_plan: planId, p_code: code }));
  },
};

// ---------- the MOVE! team (admin page). The database refuses these for everyone else. ----------
export type Person = { id: string; name: string; area: string; joined: string; hosted: number; attended: number; no_shows: number; reports: number; suspended: boolean; is_admin: boolean };
export type Dispute = { at: string; plan_title: string; plan_id: string; person: string; person_id: string; fixed: boolean };
export const team = {
  async people(search: string): Promise<Person[]> {
    return check<Person[]>(await supabase!.rpc("admin_people", { p_search: search }));
  },
  async suspend(userId: string, on: boolean) {
    check(await supabase!.rpc("admin_suspend", { p_user: userId, p_on: on }));
  },
  // Photos first: once the account is gone, nothing points at its folder any more.
  async deletePerson(userId: string) {
    await photos.removeAll(userId);
    check(await supabase!.rpc("admin_delete_person", { p_user: userId }));
  },
  async cancelPlan(planId: string) {
    check(await supabase!.rpc("admin_cancel_plan", { p_plan: planId }));
  },
  async markThere(planId: string, userId: string) {
    check(await supabase!.rpc("admin_mark_there", { p_plan: planId, p_user: userId }));
  },
  async disputes(): Promise<Dispute[]> {
    return check<Dispute[]>(await supabase!.rpc("admin_disputes", { p_days: 30 }));
  },
};
