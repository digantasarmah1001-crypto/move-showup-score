import type { ScoreEvent } from "./score";

export type Category = "Sport" | "Drinks" | "Walk" | "Food" | "Culture";

export type User = {
  id: string;
  name: string;
  area: string;
  verified: boolean;      // ID check passed (simulated in the HW2 prototype)
  hue: number;            // avatar colour
  history: ScoreEvent[];  // past plans before this prototype session (seeded users only)
  isMe?: boolean;
  demo?: boolean;          // demo person, labelled in the app
  admin?: boolean;         // MOVE! team: can open the analytics funnel
  photo?: string;          // own profile photo; none: the coloured initial
};

export type Plan = {
  id: string;
  title: string;
  category: Category;
  place: string;
  area: string;
  startsAt: number;       // epoch ms
  spots: number;          // total people including the host
  hostId: string;
  createdAt: number;
  hostCheckedInAt?: number;
  image?: string;          // photo key in public/img (falls back to the category photo)
  photo?: string;          // the host's own photo for this plan (wins over image)
  cancelledAt?: number;    // the host cancelled the plan (live version)
  demo?: boolean;          // demo plan that restarts later today
  lat?: number;            // where it meets (HW3 map)
  lng?: number;
};

export type JoinStatus = "joined" | "cancelled" | "checkedIn";

export type Join = {
  planId: string;
  userId: string;
  status: JoinStatus;
  joinedAt: number;
  cancelledAt?: number;
  checkedInAt?: number;
};

// One person's verdict on another after a plan: did they come, and how was it.
export type Rating = {
  planId: string;
  raterId: string;
  rateeId: string;
  showedUp: boolean;
  stars: number | null;   // null when marked as no-show
  createdAt: number;
};

export type AnalyticsEvent = { name: string; at: number; props?: Record<string, string | number | boolean> };

export type DB = {
  version: number;
  me: string | null;      // current user id, null before sign-up
  users: User[];
  plans: Plan[];
  joins: Join[];
  ratings: Rating[];
  events: AnalyticsEvent[];
  clockOffset: number;    // demo control: lets a tester jump to a plan's start time
  account?: { email: string | null } | null; // HW3: signed-in account (null = signed out); absent in browser-only mode
  lastMessage?: Record<string, number>;
  disputes?: string[];                       // plans where someone said you didn't come although you checked in
  blocked?: string[];                        // HW3: people you blocked (you don't see each other's plans or messages)      // HW3: newest chat message from someone else, per plan you're in
};
