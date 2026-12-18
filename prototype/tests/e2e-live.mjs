// Live test: two real accounts against the Supabase database. A hosts a plan of their own, B joins,
// B checks in with A's plan code, both rate, and A (made team for the test) suspends and deletes B.
// Usage: node tests/e2e-live.mjs https://your-app/
// Making A team needs the Supabase management API (TEAM_SQL=1, run where its token is set up);
// without it the team part is skipped. Leaves A behind (move.test.*): scripts/cleanup-test-accounts.sql removes it.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.argv[2] ?? "http://localhost:3100/";
const PROJECT = "mrbijpmiyljokhdcqtng";
const sql = (query) => execFileSync("curl", ["-s", "-X", "POST", `https://api.supabase.com/v1/projects/${PROJECT}/database/query`,
  "-H", "Content-Type: application/json", "--data", JSON.stringify({ query })]).toString();
const stamp = Date.now().toString(36);
const accounts = [`move.test.${stamp}.a@example.com`, `move.test.${stamp}.b@example.com`];
const PASSWORD = `Test-${stamp}-pass`;
// Waits until the app has nothing left to save (the screen updates before the database does).
const settled = (page) => page.waitForFunction(() => !document.querySelector("[data-saving]"), null, { timeout: 15000 }).then(() => page.waitForTimeout(400));
const ok = (cond, msg) => { console.log(cond ? "✓" : "✗", msg); if (!cond) process.exitCode = 1; };

const browser = await chromium.launch();
const errors = [];
async function newPhone() {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  // The welcome back screen is checked in tests/e2e.mjs; here it would only cover the buttons.
  await ctx.addInitScript(() => sessionStorage.setItem("move-splash-seen", "1"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (/save failed/.test(m.text())) errors.push(m.text()); });
  page.on("response", async (r) => { if (/supabase\.co/.test(r.url()) && r.status() >= 400) console.log("  HTTP", r.status(), r.request().method(), r.url().split("?")[0].split("/").slice(-1)[0], (await r.text().catch(() => "")).slice(0, 160)); });
  return { ctx, page, t: (id) => page.getByTestId(id) };
}
async function signUp({ page, t }, email, name) {
  await page.goto(BASE + "?demo=1"); // the live app ignores this: testing tools are never on
  await t("get-started").click();
  await t("email").fill(email);
  await t("password").fill(PASSWORD);
  await t("email-submit").click();
  await t("name").waitFor({ timeout: 15000 });
  await t("name").fill(name);
  await t("dob").fill("1998-05-20");
  await t("consent").check();
  await t("verify").click();
  await t("verified").waitFor();
  await t("continue").click();
  await t("post-cta").waitFor({ timeout: 15000 });
  await settled(page);
}

// ---- A signs up and posts a plan starting in 30 minutes (check-in is open from the start) ----
const A = await newPhone();
await signUp(A, accounts[0], "Alex");
ok(true, "A signed up with email and password");
const PHOTO = new URL("../public/img/padel.jpg", import.meta.url).pathname;
await A.t("post-cta").click();
await A.t("title").fill(`Live test coffee ${stamp}`);
await A.t("cat-Drinks").click();
await A.t("plan-photo-input").setInputFiles(PHOTO);
await A.page.locator(".photo-pick-img[src^='blob:']").waitFor();
await A.t("starts-30").click();
await A.t("spot-suggestion").first().click();
await A.t("publish").click();
await A.page.getByText("You're hosting ✓").first().waitFor({ timeout: 15000 });
await A.page.waitForTimeout(6000);
await settled(A.page);
const PLAN = new URL(A.page.url()).searchParams.get("id");
await A.page.reload();
await A.page.getByText("You're hosting ✓").first().waitFor({ timeout: 15000 });
ok(/\/storage\/v1\/object\/public\/photos\//.test(await A.page.locator(".hero-art .photo").getAttribute("src") ?? ""), "A's plan is saved with its own photo");
ok(await A.t("jump").count() === 0, "no Jump to start time on the live app, even with ?demo=1");
ok(await A.t("start-plan").count() === 1, "the host sees Start the plan once check-in opens");

// ---- B signs up, sees the plan with a map, joins ----
const B = await newPhone();
await signUp(B, accounts[1], "Bea");
await B.page.goto(BASE + "me/");
await B.t("my-score").waitFor({ timeout: 15000 });
ok(await B.t("demo-switch").count() === 0, "no Testing tools switch in Profile on the live app");
await B.page.goto(BASE);
await B.t(`plan-${PLAN}`).waitFor({ timeout: 15000 });
ok(true, "B sees A's plan on Today (shared data)");
await B.page.goto(BASE + `plan/?id=${PLAN}`);
const dir = await B.t("directions").getAttribute("href");
ok(/destination=41\.\d+,2\.\d+/.test(dir ?? ""), "the plan page has a map and walking directions");
await B.t("join").click();
await B.t("joined").waitFor();
await settled(B.page);
await B.page.reload();
await B.t("joined").waitFor({ timeout: 15000 });
ok(true, "B joined, and the join is saved");

// ---- check-in by the host's code ----
await B.t("code-input").fill("1234");
await B.t("code-send").click();
await B.t("code-error").waitFor({ timeout: 15000 });
ok(/hasn't started/.test(await B.t("code-error").textContent()), "before the host starts, a guest can't check in");
await A.page.reload();
await A.t("start-plan").click();
await A.page.waitForFunction(() => /^\d{4}$/.test(document.querySelector('[data-testid="plan-code"]')?.textContent ?? ""), null, { timeout: 15000 });
const code = (await A.t("plan-code").textContent()).trim();
ok(/only in person/.test(await A.t("host-code").textContent()), `the host gets the plan code (${code}) with "Share this code only in person"`);
await B.t("code-input").fill(String((Number(code) + 1) % 10000).padStart(4, "0"));
await B.t("code-send").click();
await B.page.waitForFunction(() => /not the code/.test(document.querySelector('[data-testid="code-error"]')?.textContent ?? ""), null, { timeout: 15000 });
ok(true, "a wrong code is refused");
await B.t("code-input").fill(code);
await B.t("code-send").click();
await B.page.getByText("Checked in.").first().waitFor({ timeout: 15000 });
ok(true, "the right code checks B in");
await A.page.reload();
await A.page.locator('[data-testid^="in-"]').first().waitFor({ timeout: 15000 });
ok(true, "the host's list shows B as checked in");

// ---- the code can't go in the group chat; normal messages arrive live ----
await A.page.goto(BASE + `chat/?id=${PLAN}`);
await A.t("chat-input").waitFor({ timeout: 15000 });
await B.page.goto(BASE + `chat/?id=${PLAN}`);
await B.t("chat-input").waitFor({ timeout: 15000 });
await B.page.waitForTimeout(2500); // let B's live connection open
await A.t("chat-input").fill(`the code is ${code.split("").join(" ")}`);
await A.t("chat-send").click();
await A.t("code-blocked").waitFor({ timeout: 5000 });
ok(await A.t("chat-message").count() === 0, "a message with the plan code in it isn't sent, and says why");
await A.t("chat-input").fill("I'm by the bar");
await A.t("chat-send").click();
await B.page.getByText("I'm by the bar").waitFor({ timeout: 15000 });
await B.t("chat-input").fill("On my way");
await B.t("chat-send").click();
await A.page.getByText("On my way").waitFor({ timeout: 15000 });
ok(true, "chat: A and B see each other's messages arrive live");

// ---- block and unblock ----
B.page.once("dialog", (d) => d.accept());
await B.page.goto(BASE + `plan/?id=${PLAN}`);
await B.page.locator('[data-testid^="block-"]').first().click();
await settled(B.page);
await B.page.goto(BASE + `chat/?id=${PLAN}`);
await B.page.waitForTimeout(3000);
ok(await B.page.getByText("I'm by the bar").count() === 0, "block: B no longer sees A's messages (or A's plan)");
await B.page.goto(BASE + "me/");
await B.page.locator('[data-testid^="unblock-"]').first().click();
await settled(B.page);
await B.page.goto(BASE + `chat/?id=${PLAN}`);
await B.page.getByText("I'm by the bar").waitFor({ timeout: 15000 });
ok(true, "unblock brings A's messages back");

// ---- rating: stars only, only for people who checked in ----
await A.page.goto(BASE + `plan/?id=${PLAN}`);
const beaId = (await A.page.locator('[data-testid^="in-"]').first().getAttribute("data-testid")).slice(3);
await A.t("go-rate").click();
await A.t("send-ratings").waitFor();
ok(await A.page.locator('[data-testid^="came-"], [data-testid^="noshow-"]').count() === 0, "the rating screen has no came / didn't come question");
await A.page.locator('[data-testid^="star-"][data-testid$="-5"]').first().click();
await A.t("send-ratings").click();
await A.t("done").waitFor({ timeout: 20000 });
await A.t("delta").waitFor({ timeout: 20000 });
ok(/was 65/.test(await A.t("delta").textContent()), `A rated: ${await A.t("delta").textContent()}`);
await B.page.goto(BASE + `rate/?id=${PLAN}`);
await B.t("send-ratings").waitFor({ timeout: 15000 });
await B.page.locator('[data-testid^="star-"][data-testid$="-4"]').first().click();
await B.t("send-ratings").click();
await B.t("done").waitFor({ timeout: 20000 });
await B.page.goto(BASE + `plan/?id=${PLAN}`);
await B.t("completed").waitFor({ timeout: 20000 });
await A.page.goto(BASE + "me/");
await A.page.waitForTimeout(2000);
ok((await A.t("completed-count").textContent()) === "1", "both checked in and rated: the plan is completed for both");

// ---- the host cancels a second plan: saved, and a late cancel is flagged ----
await A.page.goto(BASE + "new/");
await A.t("title").fill(`Live test walk ${stamp}`);
await A.t("cat-Walk").click();
await A.t("starts-60").click();
await A.t("spot-suggestion").first().click();
await A.t("publish").click();
await A.page.getByText("You're hosting ✓").first().waitFor({ timeout: 15000 });
await A.page.waitForTimeout(5000);
await settled(A.page);
let hostAsked = "";
A.page.once("dialog", (d) => { hostAsked = d.message(); void d.accept(); });
await A.t("host-cancel").click();
await A.t("cancelled-note").waitFor({ timeout: 15000 });
await settled(A.page);
await A.page.reload();
await A.t("cancelled-note").waitFor({ timeout: 15000 });
ok(/late cancel/.test(hostAsked), "a host can cancel their own plan, and a late cancel is flagged");

// ---- the team: suspend, unsuspend and delete an account ----
if (process.env.TEAM_SQL) {
  sql(`update public.profiles set is_admin = true where id = (select id from auth.users where email = '${accounts[0]}')`);
  await A.page.goto(BASE + "admin/");
  await A.t("people-search").waitFor({ timeout: 20000 });
  await A.t("people-search").fill("Bea");
  await A.t(`suspend-${beaId}`).waitFor({ timeout: 15000 });
  A.page.once("dialog", (d) => d.accept());
  await A.t(`suspend-${beaId}`).click();
  await A.page.waitForFunction((id) => document.querySelector(`[data-testid="suspend-${id}"]`)?.textContent === "Unsuspend", beaId, { timeout: 15000 });
  await B.page.goto(BASE);
  await B.t("suspended").waitFor({ timeout: 20000 });
  ok(true, "team: a suspended person sees 'Your account is suspended'");
  A.page.once("dialog", (d) => d.accept());
  await A.t(`suspend-${beaId}`).click();
  await A.page.waitForFunction((id) => document.querySelector(`[data-testid="suspend-${id}"]`)?.textContent === "Suspend", beaId, { timeout: 15000 });
  await B.page.reload();
  await B.t("post-cta").waitFor({ timeout: 20000 });
  ok(true, "team: unsuspended, B is back in the app");
  A.page.once("dialog", (d) => d.accept("DELETE"));
  await A.t(`delete-${beaId}`).click();
  await A.page.waitForFunction((id) => !document.querySelector(`[data-testid="person-${id}"]`), beaId, { timeout: 20000 });
  ok(true, "team: B's account is deleted from the people list");
  const left = sql(`select count(*) n from public.profiles where id = '${beaId}'`);
  ok(/"n":0/.test(left), "B's profile is gone from the database");
} else console.log("- team part skipped (TEAM_SQL not set)");

// ---- sign out and back in ----
await A.page.goto(BASE + "me/");
await A.t("sign-out").click();
await A.page.waitForURL(/welcome/, { timeout: 15000 });
await A.page.goto(BASE + "join/");
await A.page.getByText("Already have an account? Sign in").click();
await A.t("email").fill(accounts[0]);
await A.t("password").fill(PASSWORD);
await A.t("email-submit").click();
await A.t("post-cta").waitFor({ timeout: 15000 });
ok(true, "A signed out and back in and lands on Today");

ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
console.log("TEST_ACCOUNTS", accounts.join(" "));
await browser.close();
