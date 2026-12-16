// End-to-end run of the three tester tasks on the built site, on a phone-sized screen.
// Usage: node tests/e2e.mjs http://localhost:8765/move-pitch-deck/app/ [screenshot-dir]
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.argv[2] ?? "http://localhost:3000/";
const SHOTS = process.argv[3];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("dialog", (d) => d.accept());
let n = 0;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-${name}.png` }); };
const step = (msg) => console.log("✓", msg);

await page.goto(BASE);
await page.waitForURL(/\/welcome\/?$/);
await page.getByTestId("get-started").waitFor();
await shot("welcome");
step("app opens on the welcome screen");
await page.getByTestId("get-started").click();
await page.waitForURL(/\/join\/?$/);
await page.getByTestId("back").click();
await page.waitForURL(/\/welcome\/?$/);
step("back button on sign-up returns to welcome");
await page.getByTestId("get-started").click();
await page.waitForURL(/\/join\/?$/);
await shot("signup");
await page.getByTestId("name").fill("Tester");
await page.getByTestId("dob").fill("1998-05-20");
await page.getByTestId("consent").check();
await page.getByTestId("verify").click();
await page.getByTestId("verified").waitFor();
await page.getByTestId("continue").click();
await page.getByTestId("splash").waitFor();
const scene = await page.getByTestId("splash").getAttribute("data-scene");
await shot("splash");
await page.getByTestId("splash").click();
await page.getByTestId("splash").waitFor({ state: "detached" });
step(`welcome back screen shows (${scene}) and closes on tap`);
await page.getByTestId("plan-p-padel").waitFor();
await shot("tonight");
step("signed up and landed on Tonight");

// Quick join from the card, then Undo from the toast.
await page.getByTestId("quickjoin-p-pingpong").click();
await page.getByTestId("toast").waitFor();
await page.getByTestId("toast-action").click();
await page.getByTestId("quickjoin-p-pingpong").waitFor();
step("quick Join on a card works, and Undo puts it back");

// Task 1: find a plan starting tonight and join it (from the plan page's pinned Join bar).
await page.getByTestId("plan-p-padel").click();
await page.getByTestId("join").waitFor();
await shot("plan");
await page.getByTestId("join").click();
await page.getByTestId("joined").waitFor();
await shot("joined");
step("task 1: joined Padel 2 v 2 from the pinned Join bar");
await page.getByTestId("back").click();
await page.getByTestId("next-plan").waitFor();
step("on-screen back from a plan returns to Tonight (shows 'Your next plan')");
await page.getByTestId("next-plan").click();
await page.getByTestId("joined").waitFor();
await page.goBack();
await page.getByTestId("next-plan").waitFor();
step("phone/browser back from a plan returns to Tonight");
await page.getByTestId("tab-plans").click();
await page.getByTestId("myplan-p-padel").waitFor();
await shot("myplans");
step("My plans tab lists the joined plan");

// Task 2: post your own plan (from the small + Post button on Tonight).
await page.goto(BASE);
await page.getByTestId("post-cta").click();
await page.getByTestId("title").fill("Sunset walk on the beach");
await page.getByTestId("cat-Walk").click();
await page.getByTestId("starts-60").click();
await page.getByTestId("spot-suggestion").first().click();
await shot("post");
await page.getByTestId("publish").click();
await page.getByText("You're hosting ✓").first().waitFor();
await page.waitForTimeout(6500); // simulated neighbours join
await shot("hosting");
const going = await page.locator(".people .person").filter({ has: page.locator(".grow b") }).count();
if (going < 2) throw new Error("nobody joined the posted plan");
step(`task 2: posted a plan, ${going} people going`);

// Task 3: show up, check in, rate, see the new score.
await page.goto(BASE + "plan/?id=p-padel");
await page.getByTestId("jump").click();
await page.getByTestId("checkin").click();
// Today now points at the unfinished plan, one step from completing it
await page.goto(BASE);
await page.getByTestId("finish-plan").click();
step("Today shows 'Rate Padel 2 v 2' for the checked-in, unrated plan");
await page.getByTestId("came-marta").click();
await page.getByTestId("came-ana").click();
await page.getByTestId("star-marta-5").click();
await page.getByTestId("star-ana-4").click();
await shot("rate");
await page.getByTestId("send-ratings").click();
await page.getByTestId("delta").waitFor();
const delta = await page.getByTestId("delta").innerText();
await page.getByTestId("see-profile").click();
await page.getByTestId("completed-count").waitFor();
const completed = await page.getByTestId("completed-count").innerText();
await shot("score");
if (!/was 65 → now 7\d/.test(delta)) throw new Error("unexpected score change: " + delta);
step(`task 3: rated the group, score ${delta}, completed plans ${completed}`);

// Persistence: reload and the score and plan state survive.
await page.reload();
await page.getByTestId("my-score").waitFor();
if (await page.getByTestId("splash").count()) throw new Error("welcome back screen showed twice in one visit");
step("data survives a reload: " + (await page.getByTestId("my-score").innerText()));

await page.goto(BASE + "tester/");
await shot("tester");
console.log(errors.length ? "page errors: " + errors.join(" | ") : "no page errors");
await browser.close();
if (errors.length) process.exit(1);
