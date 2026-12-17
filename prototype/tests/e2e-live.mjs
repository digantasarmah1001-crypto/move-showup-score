// Live test (HW3): two real accounts against the Supabase database.
// Usage: node tests/e2e-live.mjs https://your-app.vercel.app/
// Leaves two test accounts behind (emails move.test.*); the team deletes them in Supabase afterwards.
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.argv[2] ?? "http://localhost:3100/";
// The demo plan the test joins: Padel 2 v 2, or another one with PLAN=<id> when Padel is busy.
// Pick a demo plan with no real people in it: the test chats, blocks and rates everyone in the plan.
const PADEL = process.env.PLAN || "00000000-0000-4000-8000-0000000000a3";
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
  await page.goto(BASE + "?demo=1"); // testing tools on: the demo clock button and demo joins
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
  await t(`plan-${PADEL}`).waitFor({ timeout: 15000 });
  await settled(page);
}

// ---- person A: sign up, join, check in, rate ----
const A = await newPhone();
await signUp(A, accounts[0], "Alex");
ok(true, "A signed up with email and password and sees the demo plans from the database");
await A.t(`plan-${PADEL}`).click();
await A.t("join").click();
await A.t("joined").waitFor();
ok(true, "task 1: A joined Padel 2 v 2");
await settled(A.page);
await A.page.reload();
await A.t("joined").waitFor({ timeout: 15000 });
ok(true, "the join is saved in the database (still there after a reload)");

// ---- person B: separate account sees A going, but not A's own plans ----
const B = await newPhone();
await signUp(B, accounts[1], "Bea");
await B.page.goto(BASE + `plan/?id=${PADEL}`);
await B.page.getByText("Alex").first().waitFor({ timeout: 15000 });
ok(true, "B sees Alex in Padel's 'Who's going' (shared data)");
await B.t("tab-plans").click().catch(async () => { await B.page.goto(BASE + "plans/"); });
await B.page.goto(BASE + "plans/");
await B.page.waitForTimeout(1500);
ok(await B.page.locator('[data-testid^="myplan-"]').count() === 0, "B's My plans is empty: each person sees their own plans");

// ---- maps: Tonight's map shows the plans as pins; a plan shows where to meet ----
await B.page.goto(BASE);
await B.t("view-map").click();
await B.page.locator(".map-pin span").first().waitFor({ timeout: 15000 });
if (process.env.SHOTS) { await B.page.waitForTimeout(1500); await B.page.screenshot({ path: `${process.env.SHOTS}/map.png` }); }
ok(await B.page.locator(".map-pin span").count() >= 1, `Tonight's map shows ${await B.page.locator(".map-pin span").count()} plans as pins`);
await B.page.goto(BASE + `plan/?id=${PADEL}`);
const dir = await B.t("directions").getAttribute("href");
if (process.env.SHOTS) { await B.t("directions").scrollIntoViewIfNeeded(); await B.page.waitForTimeout(1500); await B.page.screenshot({ path: `${process.env.SHOTS}/plan-map.png` }); }
ok(/destination=41\.\d+,2\.\d+/.test(dir ?? ""), "plan page has a map and walking directions to the meeting spot");

// ---- group chat: B joins Padel too, then A and B message each other live ----
await B.t("join").click();
await B.t("open-chat").waitFor({ timeout: 15000 });
await settled(B.page);
await B.t("open-chat").click();
await B.t("chat-input").waitFor();
await A.page.goto(BASE + `chat/?id=${PADEL}`);
await A.t("chat-input").waitFor({ timeout: 15000 });
await A.page.waitForTimeout(2500); // let A's live connection open
await B.t("chat-input").fill("Hi! I'll be at court 3 by the bar");
await B.t("chat-send").click();
await A.page.getByText("I'll be at court 3 by the bar").waitFor({ timeout: 15000 });
ok(true, "chat: A sees B's message arrive live, without reloading");
await A.t("chat-input").fill("Perfect, see you there");
await A.t("chat-send").click();
await B.page.getByText("Perfect, see you there").waitFor({ timeout: 15000 });
ok(true, "chat: B sees A's reply live");
await B.page.reload();
await B.page.getByText("Perfect, see you there").waitFor({ timeout: 15000 });
ok(await B.t("chat-message").count() === 2, "chat history is saved (2 messages after a reload)");
if (process.env.SHOTS) { await B.page.waitForTimeout(800); await B.page.screenshot({ path: `${process.env.SHOTS}/chat.png` }); }

// ---- safety: B blocks A, A's messages disappear for B; B unblocks in Profile ----
B.page.once("dialog", (d) => d.accept());
await B.page.goto(BASE + `plan/?id=${PADEL}`);
await B.page.locator('[data-testid^="block-"]').first().waitFor({ timeout: 15000 });
await B.page.waitForTimeout(1000);
const alexId = await B.page.locator('[data-testid^="block-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")).find((x) => x && !x.includes("-00000000-0000-4000-8000-00000000000"))); // not a demo person
await B.t(alexId).click();
await settled(B.page);
await B.page.goto(BASE + `chat/?id=${PADEL}`);
await B.t("chat-input").waitFor();
await B.page.waitForTimeout(2500);
ok(await B.page.getByText("Perfect, see you there").count() === 0, "block: B no longer sees A's chat messages");
await B.page.goto(BASE + "me/");
await B.page.locator('[data-testid^="unblock-"]').first().click();
await settled(B.page);
await B.page.goto(BASE + `chat/?id=${PADEL}`);
await B.page.getByText("Perfect, see you there").waitFor({ timeout: 15000 });
ok(true, "unblock in Profile brings A's messages back");

// ---- photos: a profile photo survives a reload; a plan can carry its own photo ----
const PHOTO = new URL("../public/img/padel.jpg", import.meta.url).pathname;
await B.page.goto(BASE + "me/");
await B.t("my-photo-input").setInputFiles(PHOTO);
await B.page.locator(".card.center .avatar-photo").waitFor({ timeout: 15000 });
await settled(B.page);
await B.page.reload();
await B.page.locator(".card.center .avatar-photo").waitFor({ timeout: 15000 });
ok(/\/storage\/v1\/object\/public\/photos\//.test(await B.page.locator(".card.center .avatar-photo").getAttribute("src") ?? ""), "profile photo is uploaded and still there after a reload");

// ---- task 2: B posts a plan (with a photo), demo people join it ----
await B.page.goto(BASE);
await B.t("post-cta").click();
await B.t("title").fill("Live test walk");
await B.t("cat-Walk").click();
await B.t("plan-photo-input").setInputFiles(PHOTO);
await B.page.locator(".photo-pick-img[src^='blob:']").waitFor();
await B.t("starts-60").click();
await B.t("spot-suggestion").first().click();
await B.t("publish").click();
await B.page.getByText("You're hosting ✓").first().waitFor({ timeout: 15000 });
await B.page.waitForTimeout(8000);
await settled(B.page);
await B.page.reload();
await B.page.waitForTimeout(2500);
const going = await B.page.locator(".people .person").filter({ has: B.page.locator(".grow b") }).count();
ok(going >= 2, `task 2: B posted a plan, saved in the database, ${going} people going after demo joins`);
ok(/\/storage\/v1\/object\/public\/photos\//.test(await B.page.locator(".hero-art .photo").getAttribute("src") ?? ""), "the posted plan shows its own uploaded photo");

// ---- the host cancels the plan they posted: it's saved, flagged as late, and leaves Today ----
let hostAsked = "";
B.page.once("dialog", (d) => { hostAsked = d.message(); void d.accept(); });
await B.t("host-cancel").click();
await B.t("cancelled-note").waitFor({ timeout: 15000 });
await settled(B.page);
await B.page.reload();
await B.t("cancelled-note").waitFor({ timeout: 15000 });
await B.page.goto(BASE + "plans/");
await B.page.locator('[data-testid^="cancelled-"]').first().waitFor({ timeout: 15000 });
ok(/late cancel/.test(hostAsked), "a host can cancel their own plan: it's saved, shows as cancelled, and a late cancel is flagged");

// ---- evidence: B checks in too, so A's "didn't come" about B is disputed and doesn't count ----
await B.page.goto(BASE + `plan/?id=${PADEL}`);
await B.t("checkin").or(B.t("jump")).first().waitFor({ timeout: 15000 });
if (await B.t("jump").count()) await B.t("jump").click();
await B.t("checkin").click();
await settled(B.page);

// ---- meet codes: A types B's code, which records that they met and checks A in ----
await B.page.reload();
await B.page.waitForFunction(() => /^\d{4}$/.test(document.querySelector('[data-testid="my-meet-code"]')?.textContent ?? ""), null, { timeout: 15000 });
const beaCode = (await B.t("my-meet-code").textContent()).trim();
await A.page.goto(BASE + `plan/?id=${PADEL}`);
await A.t("checkin").or(A.t("jump")).first().waitFor({ timeout: 15000 });
if (await A.t("jump").count()) await A.t("jump").click(); // check-in is already open when the plan starts within 30 minutes
await A.t("meet-input").fill(String((Number(beaCode) + 1) % 10000).padStart(4, "0"));
await A.t("meet-confirm").click();
await A.page.getByText("doesn't match anyone").waitFor({ timeout: 15000 });
await A.t("meet-input").fill(beaCode);
await A.t("meet-confirm").click();
await A.t("met-list").waitFor({ timeout: 15000 });
ok(/Bea/.test(await A.t("met-list").textContent()), "meet codes: a wrong code is refused, the right one shows 'Met in person ✓ Bea'");

// ---- task 3: A (checked in by the meeting) rates ----
await A.page.reload();
await A.t("go-rate").or(A.t("checkin")).first().waitFor({ timeout: 15000 });
if (await A.t("checkin").count()) await A.t("checkin").click();
await A.t("go-rate").click();
await A.t("send-ratings").waitFor();
for (const c of await A.page.locator('[data-testid^="came-"]').all()) await c.click();
for (const s of await A.page.locator('[data-testid^="star-"][data-testid$="-5"]').all()) await s.click();
const beaNoShow = A.page.locator(".rate-row", { hasText: "Bea" }).locator('[data-testid^="noshow-"]');
let asked = "";
A.page.once("dialog", (d) => { asked = d.message(); void d.accept(); });
await beaNoShow.click();
ok(/checked in/.test(asked), "marking someone who checked in as 'didn't come' asks first");
await A.t("send-ratings").click();
await A.t("done").waitFor({ timeout: 20000 });
await A.t("delta").waitFor({ timeout: 20000 });
await A.t("see-profile").click();
await A.t("my-score").waitFor({ timeout: 20000 });
await A.page.waitForTimeout(2500);
const delta = await A.t("delta").textContent().catch(() => "");
ok(/was 65/.test(delta ?? ""), `task 3: A rated the group, score ${delta}`);
await A.page.reload();
await A.t("my-score").waitFor({ timeout: 15000 });
await A.page.waitForTimeout(2000);
ok((await A.t("completed-count").textContent()) === "1", "the completed plan is saved (1 after a reload)");

// ---- B rates too, then sees that A's "didn't come" doesn't count against them ----
await B.page.goto(BASE + `rate/?id=${PADEL}`);
await B.t("send-ratings").waitFor({ timeout: 15000 });
for (const c of await B.page.locator('[data-testid^="came-"]').all()) await c.click();
for (const s of await B.page.locator('[data-testid^="star-"][data-testid$="-4"]').all()) await s.click();
await B.t("send-ratings").click();
await B.t("done").waitFor({ timeout: 20000 });
await B.page.goto(BASE + "me/");
await B.t("dispute-note").waitFor({ timeout: 20000 });
ok(true, "B sees that a 'didn't come' vote was set aside because B checked in");

// ---- sign out and back in ----
await A.t("sign-out").click();
await A.page.waitForURL(/welcome/, { timeout: 15000 });
await A.page.goto(BASE + "join/");
await A.page.getByText("Already have an account? Sign in").click();
await A.t("email").fill(accounts[0]);
await A.t("password").fill(PASSWORD);
await A.t("email-submit").click();
await A.t("post-cta").waitFor({ timeout: 15000 });
ok(true, "A signed out and back in and lands on Today");

// ---- B deletes their account ----
await B.page.goto(BASE + "me/");
B.page.once("dialog", (d) => d.accept("DELETE"));
await B.t("delete-account").click();
await B.page.waitForURL(/welcome/, { timeout: 20000 });
await B.page.goto(BASE + "join/");
await B.page.getByText("Already have an account? Sign in").click();
await B.t("email").fill(accounts[1]);
await B.t("password").fill(PASSWORD);
await B.t("email-submit").click();
await B.page.getByText("don't match").waitFor({ timeout: 15000 });
ok(true, "delete my account: B is signed out and can't sign in again");

ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
console.log("TEST_ACCOUNTS", accounts.join(" "));
await browser.close();
