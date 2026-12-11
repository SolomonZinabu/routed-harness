// The estimator's anchor test: the brief's worked example, verbatim.
// A 60,000-token prefix: staying on a warm cache reads at 0.05 of base input;
// switching rebuilds the cache at full price times the write premium, scaled
// by the target's price ratio — 3,000 vs 15,000 token-equivalents when the
// target is five times cheaper. If this test breaks, the economics broke.

import { test } from "node:test";
import assert from "node:assert/strict";
import { priceNextCall } from "../src/estimator.ts";

const strongish = { input: 1, output: 2, cachedRead: 0.05, cacheWritePremium: 1.0, cacheLifetimeMin: 5 };
const fiveTimesCheaper = { input: 0.2, output: 0.5, cachedRead: 0.01, cacheWritePremium: 1.25, cacheLifetimeMin: 5 };
const PREFIX = 60_000;

test("the brief's worked example: stay 3,000 vs switch 15,000", () => {
  const est = priceNextCall(PREFIX, strongish, fiveTimesCheaper, 1 /* cache warm */);
  assert.equal(est.stayCost, 3_000);
  assert.equal(est.switchCost, 15_000);
  assert.equal(est.paysImmediately, false);
});

test("a cold cache makes staying full-price, so a cheap switch can pay at once", () => {
  const est = priceNextCall(PREFIX, strongish, fiveTimesCheaper, 60 /* past lifetime */);
  assert.equal(est.stayCost, 60_000); // full input, no cache to read
  assert.equal(est.paysImmediately, true); // 15,000 < 60,000
  assert.match(est.reason, /cache cold/);
});

test("staying on an equal-priced model is never dearer than switching", () => {
  const est = priceNextCall(PREFIX, strongish, strongish, 1);
  assert.equal(est.paysImmediately, false);
});
