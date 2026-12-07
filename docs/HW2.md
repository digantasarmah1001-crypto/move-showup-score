# HW2 · MOVE! prototype: "Tonight's plans + show-up score"

## 1. Problem

Newcomers in Barcelona have free evenings but no local circle. The usual workarounds (expat WhatsApp groups, free meetups) fail because nobody commits: about 28% of people who sign up for free events don't show, and 55% of the 80 people we surveyed said their biggest fear is that the other person won't come. This feature lets a newcomer join a plan starting in the next few hours, with ID-verified people whose **show-up score** shows whether they actually turn up, and earn their own score by showing up.

## 2. Wireframes

Low-fidelity, drawn before any code: [`wireframes/wireframes.png`](wireframes/wireframes.png) (source: [`wireframes.html`](wireframes/wireframes.html)).

Flow: problem → 1 sign up + ID check → 2 browse plans starting soon, each host showing a score → 3 decide and join (or 2b post a plan) → 4 show up and check in → 5 mark who came and rate → 6 see your score go up.

## 3. Prototype

- **Live link:** https://digantasarmah1001-crypto.github.io/move-pitch-deck/app/ (works on phone and desktop)
- **Code:** [`prototype/`](../prototype) on branch `hw2-prototype`. Next.js 16 + TypeScript, using the tested score formula from this repo.
- **Why this stack:** the same Next.js app deploys to Vercel in HW3 with API routes and a database. In HW2 the data lives in each tester's browser, so every tester starts clean.

## 4. Test script (Monday)

**Setup (moderator):**
- Open the link on the tester's phone or laptop.
- If the device was used before, go to *My score → Tester tools → Reset for the next tester*.
- Say: *"Imagine you moved to Barcelona two months ago. It's a weekday evening and you're free. Think out loud; there are no wrong answers."*
- The moderator doesn't help unless the tester is stuck for 60 seconds.

**First, sign up:** enter a first name and verify your ID. The ID check is simulated.

| # | Task (read aloud) | Success = | Watch / ask |
|---|---|---|---|
| **1** | "Find something to do in the next couple of hours that you'd actually go to, and sign up for it." | Joins any plan: "You're in ✓" shown, ≤ 2 min | Do they look at the host's score before joining? Ask: *"What did the number on the card tell you? Would you trust this person to show up?"* |
| **2** | "Nothing fits? Post your own plan for later tonight so others can join." | Publishes a plan with what / when / where, ≤ 2 min | Which field slows them down? Ask: *"Would you post this for real? What would stop you?"* |
| **3** | "It's now time for the plan you joined in task 1. You've arrived: let the app know you're there, then tell it how it went. What's your show-up score now?" | Checks in (using the *Jump to start time* demo button), rates everyone, and reads their new score aloud (65 → ~73), ≤ 3 min | Do they understand why the score changed? Ask: *"Would you rate a no-show honestly? Would a score change how reliably you show up?"* |

**After the tasks (2 min):**
1. *On a scale of 1–5, how likely would you be to use this next week?*
2. *What would you change first?*

**Record per tester:**
- success / fail and time for each task;
- the 1–5 answer;
- quotes;
- the funnel from *Tester tools* (signup → join → post → check-in → ratings → completed).

**Targets:**
- ≥ 4 of 5 testers complete all three tasks;
- median ≤ 6 min in total;
- ≥ 3 of 5 mention the score unprompted when choosing a plan.
