# MOVE! · Tonight's plans + show-up score (HW2 prototype)

A working prototype of MOVE!'s core feature: a newcomer in Barcelona finds a plan starting in the next few hours,
sees each person's **show-up score**, joins, shows up, checks in, rates the group, and watches their own score change.

**Live:** https://digantasarmah1001-crypto.github.io/move-pitch-deck/app/

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000.

```bash
npm test
```

Checks that `src/lib/score.ts` gives exactly the same scores as the tested playground (`../score.js`) on 2,000 random histories.

```bash
npm run build:pages
```

Builds the static version for GitHub Pages into `out/`, served under `/move-pitch-deck/app`.

## How it works

| Piece | File | Notes |
|---|---|---|
| Show-up score | `src/lib/score.ts` | 1:1 port of `../score.js`: 70% reliability (Beta prior 2/1, 30-day half-life, late cancel = ½) + 30% Bayesian rating |
| Data + actions | `src/lib/store.ts` | users, plans, joins, ratings, analytics events. HW2 keeps them in the browser (localStorage) |
| Seed data | `src/lib/seed.ts` | the five playground personas (Marta, Leo, Sam, Nico, Ana) with seeded histories; plans start relative to "now" |
| Screens | `src/app/*` | `/join` sign-up + simulated ID check · `/` tonight · `/plan` detail, join, check-in · `/new` post · `/rate` · `/me` score · `/tester` funnel + reset |

**Simulated in HW2, real in HW3:**
- the ID check;
- other people joining your plan;
- other people rating you back;
- the "jump to start time" demo control, so a tester can finish the whole loop in one sitting.

## Towards HW3 (live service)

The screens only talk to `store.ts`. To go live, replace its load/save with a database and deploy on Vercel (`npm run build`, no `STATIC_EXPORT`):

- **Database:** users, plans, joins and ratings become Postgres tables (Supabase), with relations plan → joins → ratings.
- **Authentication:** email / Google sign-in, so each user sees their own score.
- **Notifications:** reminder email 1 h before a plan (reminders cut no-shows ~29% in health-care studies).
- **A/B split:** score shown vs hidden, metric = show-up rate (HW1 risk 2).
- **Analytics:** the events already tracked in `store.ts` (`signup`, `view_plan`, `join_plan`, `post_plan`, `check_in`, `ratings_submitted`, `plan_completed`) feed a funnel dashboard.
