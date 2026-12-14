// Checks that src/lib/score.ts gives exactly the same results as the tested ../../score.js
// on 2,000 random histories, plus the playground's own checks via tests.js.
import assert from "node:assert/strict";
import test from "node:test";
import * as js from "../../score.js";
import * as ts from "../src/lib/score.ts";

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test("TS port matches score.js on random histories", () => {
  const r = rng(42);
  for (let i = 0; i < 2000; i++) {
    const events = Array.from({ length: Math.floor(r() * 30) }, () => {
      const showedUp = r() < 0.7; const cancelledLate = !showedUp && r() < 0.4;
      return { daysAgo: r() * 120, showedUp, cancelledLate, rating: showedUp ? 1 + Math.floor(r() * 5) : null };
    });
    const a = js.showUpBreakdown(events), b = ts.showUpBreakdown(events);
    assert.equal(b.score, a.score); assert.equal(b.label, a.label);
    assert.ok(Math.abs(b.reliability - a.reliability) < 1e-12);
  }
});

test("new member starts at 65, one 5-star show-up lifts them to 73", () => {
  assert.equal(ts.showUpScore([]), 65);
  assert.equal(ts.showUpScore([{ daysAgo: 0, showedUp: true, cancelledLate: false, rating: 5 }]), 73);
});

test("a no-show lowers the score, a late cancel less so", () => {
  const base = [{ daysAgo: 1, showedUp: true, cancelledLate: false, rating: 5 }];
  const noShow = ts.showUpScore([...base, { daysAgo: 0, showedUp: false, cancelledLate: false, rating: null }]);
  const late = ts.showUpScore([...base, { daysAgo: 0, showedUp: false, cancelledLate: true, rating: null }]);
  assert.ok(noShow < late && late < ts.showUpScore(base));
});
