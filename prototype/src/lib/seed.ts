// seed.ts: the people and plans a tester sees on first load.
// The five personas and their seeded histories come from ../sim.js, so the scores
// match the show-up score playground. Plans start relative to "now" so there is
// always something happening in the next few hours.
import type { ScoreEvent } from "./score";
import type { Category, DB, Join, Plan, User } from "./types";
import { knownPosition } from "./places";

export const DEFAULT_SEED = 16102341;
const HISTORY_DAYS = 90;

export function mulberry32(seed: number) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Persona = {
  id: string; name: string; area: string; hue: number;
  eventCount: number; historyDays: number;
  showChance: (daysAgo: number) => number; lateCancelShare: number; ratingCenter: number; ratingSpread: number;
};

// Same behaviour as the playground personas.
export const PERSONAS: Persona[] = [
  { id: "marta", name: "Marta", area: "Poblenou", hue: 88, eventCount: 20, historyDays: HISTORY_DAYS, showChance: () => 0.95, lateCancelShare: 0.5, ratingCenter: 4.5, ratingSpread: 1 },
  { id: "leo", name: "Leo", area: "Barceloneta", hue: 200, eventCount: 20, historyDays: HISTORY_DAYS, showChance: () => 0.3, lateCancelShare: 0.3, ratingCenter: 4.0, ratingSpread: 1 },
  { id: "sam", name: "Sam", area: "Gràcia", hue: 30, eventCount: 1, historyDays: 7, showChance: () => 1, lateCancelShare: 0, ratingCenter: 5, ratingSpread: 0 },
  { id: "nico", name: "Nico", area: "El Born", hue: 320, eventCount: 20, historyDays: HISTORY_DAYS, showChance: () => 0.25, lateCancelShare: 0, ratingCenter: 5, ratingSpread: 0 },
  { id: "ana", name: "Ana", area: "Poblenou", hue: 160, eventCount: 20, historyDays: HISTORY_DAYS, showChance: (d) => (d > 60 ? 0.2 : 0.95), lateCancelShare: 0.3, ratingCenter: 4.5, ratingSpread: 1 },
];

function randomRating(p: Persona, random: () => number) {
  const raw = p.ratingCenter + (random() - 0.5) * 2 * p.ratingSpread;
  return Math.min(5, Math.max(1, Math.round(raw)));
}

function randomEvent(p: Persona, random: () => number): ScoreEvent {
  const daysAgo = Math.floor(random() * p.historyDays);
  const showedUp = random() < p.showChance(daysAgo);
  const cancelledLate = !showedUp && random() < p.lateCancelShare;
  return { daysAgo, showedUp, cancelledLate, rating: showedUp ? randomRating(p, random) : null };
}

export function seedUsers(seed = DEFAULT_SEED): User[] {
  const random = mulberry32(seed);
  return PERSONAS.map((p) => {
    const history = Array.from({ length: p.eventCount }, () => randomEvent(p, random));
    history.sort((x, y) => y.daysAgo - x.daysAgo);
    return { id: p.id, name: p.name, area: p.area, hue: p.hue, verified: true, history, demo: true };
  });
}

const MIN = 60_000;

type PlanSeed = { id: string; title: string; category: Category; place: string; area: string; inMin: number; spots: number; host: string; joined: string[]; image: string };

const PLAN_SEEDS: PlanSeed[] = [
  { id: "p-pingpong", title: "Ping-pong on the rambla", category: "Sport", place: "Rambla del Poblenou tables", area: "Poblenou", inMin: 40, spots: 4, host: "marta", joined: [] , image: "pingpong" },
  { id: "p-sunset", title: "Sunset walk to the bunkers", category: "Walk", place: "Bunkers del Carmel", area: "Gràcia", inMin: 70, spots: 6, host: "sam", joined: ["ana"] , image: "sunset" },
  { id: "p-padel", title: "Padel 2 v 2", category: "Sport", place: "Club Poblenou, court 3", area: "Poblenou", inMin: 110, spots: 4, host: "marta", joined: ["ana"] , image: "padel" },
  { id: "p-run", title: "Beach run 5K", category: "Sport", place: "Bogatell beach, lifeguard tower", area: "Barceloneta", inMin: 140, spots: 8, host: "leo", joined: ["nico", "sam"] , image: "run" },
  { id: "p-vermut", title: "Vermut & chat", category: "Drinks", place: "Bar Electricitat", area: "Barceloneta", inMin: 170, spots: 5, host: "ana", joined: ["marta"] , image: "vermut" },
  { id: "p-tapas", title: "Language exchange tapas", category: "Food", place: "Plaça del Sol", area: "Gràcia", inMin: 175, spots: 6, host: "nico", joined: ["leo"] , image: "tapas" },
];

export function seedDB(now: number): DB {
  const plans: Plan[] = [];
  const joins: Join[] = [];
  for (const s of PLAN_SEEDS) {
    plans.push({ id: s.id, title: s.title, category: s.category, place: s.place, area: s.area,
      startsAt: now + s.inMin * MIN, spots: s.spots, hostId: s.host, createdAt: now - 30 * MIN, image: s.image, demo: true, lat: knownPosition(s.place, s.area)?.[0], lng: knownPosition(s.place, s.area)?.[1] });
    for (const u of s.joined) joins.push({ planId: s.id, userId: u, status: "joined", joinedAt: now - 10 * MIN });
  }
  return { version: 2, me: null, users: seedUsers(), plans, joins, ratings: [], events: [], clockOffset: 0 };
}

// Demo plans get their times on the first visit. Hours later they would all be in the past and
// Tonight would be empty, so any demo plan the user has no part in moves forward again once it has started.
export function refreshDemoPlans(db: DB, now: number): boolean {
  let changed = false;
  for (const s of PLAN_SEEDS) {
    const plan = db.plans.find((p) => p.id === s.id);
    if (!plan || plan.startsAt > now - 15 * MIN) continue;
    const involved = plan.hostId === db.me || db.joins.some((j) => j.planId === s.id && j.userId === db.me);
    if (involved) continue;
    plan.startsAt = now + s.inMin * MIN;
    plan.createdAt = now - 30 * MIN;
    plan.hostCheckedInAt = undefined;
    changed = true;
  }
  return changed;
}

// Fixed database ids for the demo people and plans (HW3: they live in Supabase, flagged is_demo).
export const DEMO_IDS: Record<string, string> = {
  marta: "00000000-0000-4000-8000-000000000001", leo: "00000000-0000-4000-8000-000000000002",
  sam: "00000000-0000-4000-8000-000000000003", nico: "00000000-0000-4000-8000-000000000004",
  ana: "00000000-0000-4000-8000-000000000005",
  "p-pingpong": "00000000-0000-4000-8000-0000000000a1", "p-sunset": "00000000-0000-4000-8000-0000000000a2",
  "p-padel": "00000000-0000-4000-8000-0000000000a3", "p-run": "00000000-0000-4000-8000-0000000000a4",
  "p-vermut": "00000000-0000-4000-8000-0000000000a5", "p-tapas": "00000000-0000-4000-8000-0000000000a6",
};
