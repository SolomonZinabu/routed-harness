// The policy floors: the engine advises, the policy decides. These tests are
// the interim's easy-ticket scenario as code — a floor holds even when the
// advice (and the task text behind it) says cheap.

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPolicy, DEFAULT_POLICY } from "../src/floors.ts";

const midCtx = { currentTier: "cheap" as const, touchesSensitivePath: false, cacheIsWarm: false };

test("a sensitive path floors the tier to strong, whatever the engine suggests", () => {
  const d = applyPolicy(DEFAULT_POLICY, { tier: "cheap", effort: "low" }, { ...midCtx, touchesSensitivePath: true });
  assert.equal(d.tier, "strong");
  assert.match(d.rule, /floor/);
});

test("a warm cache defers a step-down: the switch would rebuild it", () => {
  const d = applyPolicy(DEFAULT_POLICY, { tier: "cheap", effort: "default" }, { currentTier: "strong", touchesSensitivePath: false, cacheIsWarm: true });
  assert.equal(d.tier, "strong");
  assert.match(d.rule, /no-switch/);
});

test("a cold cache lets a step-down through", () => {
  const d = applyPolicy(DEFAULT_POLICY, { tier: "cheap", effort: "default" }, { currentTier: "strong", touchesSensitivePath: false, cacheIsWarm: false });
  assert.equal(d.tier, "cheap");
  assert.match(d.rule, /accepted/);
});

test("a step-UP is never blocked by the warm-cache rule (floors only push up)", () => {
  const d = applyPolicy(DEFAULT_POLICY, { tier: "strong", effort: "high" }, { currentTier: "cheap", touchesSensitivePath: false, cacheIsWarm: true });
  assert.equal(d.tier, "strong");
});

test("effort passes through untouched", () => {
  for (const effort of ["low", "default", "high"] as const) {
    assert.equal(applyPolicy(DEFAULT_POLICY, { tier: "cheap", effort }, midCtx).effort, effort);
  }
});
