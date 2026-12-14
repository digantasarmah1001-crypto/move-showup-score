# HW3 · MOVE! as a live service

**Live app:** https://digantasarmah1001-crypto.github.io/move-pitch-deck/live/
(phone or desktop; sign in with Google or with an email and password)

**Code:** [`prototype/`](../prototype). Database setup in [`prototype/supabase/migrations`](../prototype/supabase/migrations).

**Stack:** Next.js + TypeScript in the browser, Supabase (Postgres, sign-in, realtime) as the backend, OpenStreetMap for maps. Hosted as static files on GitHub Pages: the app has no server of its own, because the database enforces who may read and write what.

The HW2 prototype is still at https://digantasarmah1001-crypto.github.io/move-pitch-deck/app/ (one copy per phone, no accounts).

## Features from the menu

| # | Feature | Done means | Where to see it |
|---|---|---|---|
| 1 | Database | Data survives a reload; relations between entities | Join a plan, reload: still joined. Your partner sees you in "Who's going" |
| 2 | Authentication | Google or email sign-in; each person sees their own data | Get started → Continue with Google. My plans and Profile show only your own |
| 3 | Analytics | 3–5 key events and a funnel dashboard | Profile → Analytics funnel (team accounts only) |
| 4 | External integration: maps | An external API in the product | Tonight → Map; a plan's "Where you meet" → Directions |

### 1. Database

**Why MOVE! needs it:** a plan only works if the other person sees it. Your partner's plan has to appear on your phone, and a show-up score only means something if it's built from other people's ratings, not stored on your own phone.

**What's in it:** `profiles` → `plans` (each has a host) → `joins` (who is going) → `ratings` (who rated whom after a plan); plus `messages` (group chat) and `events` (analytics). Every table has row-level security: everyone signed in can see plans and who is going; people can only change their own rows; a plan can't take more people than it has spots.

**Trade-off:** we took Supabase off the shelf (hosted Postgres with a ready-made API) instead of writing and running our own backend server. We built the schema and the security rules ourselves, including `score_rows()`, which gives the app each person's per-plan result without revealing who gave which stars. Why: a student team can't keep a server running and patched; with the rules inside the database, the app itself can be plain static files.

### 2. Authentication

**Why MOVE! needs it:** a show-up score belongs to one person. Without accounts anyone could reset theirs by clearing the browser, and joining or rating someone has to be tied to someone accountable.

**What it does:** Continue with Google, or email and password, then a short profile (first name, neighbourhood, ID check). My plans, Profile, the ratings you gave and your events are visible only to you; the database enforces this, not just the screens.

**Trade-off:** we took Supabase Auth off the shelf (password storage, Google sign-in, sessions): we'd never write password security ourselves. We built the profile step. Two honest limits:
- **The ID check is simulated** and labelled "demo". Real ID checks come from paid services that charge per check (e.g. Stripe Identity, Veriff); MOVE! would add one before launch.
- **Email confirmation is off.** Supabase's free plan sends 2 emails an hour, which would block a class test. Before launch we'd connect our own email service and switch it back on.

### 3. Analytics

**Why MOVE! needs it:** our two North Stars are new verified sign-ups and completed plans (people showed up and rated each other). We need to see both, and where people drop off between signing up and completing a plan.

**What it does:** the app records five key events in the database: `signup` → `join_plan` → `check_in` → `ratings_submitted` → `plan_completed`. The **Analytics funnel** page shows how many people reached each step (7, 14 or 30 days), the drop between steps, and both North Stars. Demo people never count. Only accounts marked as team can open it.

**Trade-off:** we built this ourselves (an events table and two database functions) instead of using PostHog or Google Analytics. A "completed plan" needs ratings in both directions, which only our database knows; and there's no third-party tracking or cookie banner. What we gave up: ready-made retention charts, cohorts and session replays. If we need those, we'd send the same five events to PostHog as well.

### 4. External integration: maps (OpenStreetMap)

**Why MOVE! needs it:** plans start within a few hours, so "how far is it and how do I get there" decides whether someone joins. It was also the first remark from the HW2 test.

**What it does:** a List/Map switch on Tonight with every plan pinned by start time; **Near me** sorts plans by distance and shows "1.2 km away"; each plan shows where you meet on a small map with walking **Directions**. Meeting spots are looked up on OpenStreetMap (Nominatim), limited to Barcelona; if a typed spot isn't found, the plan uses its neighbourhood's centre.

**Trade-off:** we took Leaflet with OpenStreetMap maps and search off the shelf instead of Google Maps Platform: free, no API key and no billing account. Directions hand over to Google Maps, which people already use. We built the spot list (coordinates looked up once, see `scripts/geocode-places.mjs`) and the distance sorting. Your location is used only on your phone and never saved. Limit: OpenStreetMap's free servers are for light use; at scale we'd move to a paid map provider.

## Also built (not on the menu)

**Group chat per plan.** The second remark from the HW2 test: groups couldn't talk before meeting. Each plan has its own chat, readable only by the people in it (enforced by the database: leave the plan and you lose the chat). Messages arrive instantly through Supabase Realtime. Trade-off: Realtime instead of a chat service like Stream or Sendbird, because it reuses the same accounts and rules; we gave up push notifications, read receipts and photos.

**Demo mode** (labelled "demo" everywhere): five demo people and six demo plans keep Tonight from being empty, and a *Jump to start time* button moves the clock on that phone only, so a test doesn't have to wait for a real start time.

## How it was tested

- **Security rules:** 17 checks on a local Postgres (`npm run test:sql`). Among them: nobody can act as someone else, make themselves admin, overfill a plan, read others' ratings or events, or read or post in a chat for a plan they're not in.
- **Two real accounts on the live link** (`npm run test:live`): sign-up; join and reload; the second person sees the first in "Who's going" but not their plans; map pins and directions; a two-way live chat that survives a reload; posting a plan; check-in and rating (score 65 → 73); sign out and back in. All pass with no page errors.
- **Score formula:** the 1:1 port of `score.js` still passes its parity tests (`npm test`).

## Known limits

- ID check simulated; email confirmation off (see Authentication).
- The demo clock button is for testing only.
- Supabase's free plan pauses a project after a week without use. Open the app before Demo Day so it's awake.
