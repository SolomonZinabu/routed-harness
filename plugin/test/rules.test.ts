// The rules engine: deterministic, no LLM, and honest — it refuses to route
// on untuned thresholds rather than guessing (a guessed threshold is a
// fabricated number with extra steps).

import { test } from "node:test";
import assert from "node:assert/strict";
import { rulesEngine } from "../src/engines/rules.ts";
import type { Features } from "../src/engine.ts";

const base: Features = {
  callsSoFar: 3, current: "cheap", cleanBreakOK: false, lastEditFailed: false,
  editsSoFar: 0, activeSignals: [], promptTokens: 10_000,
};

test("untuned thresholds refuse to advise (no guessed routing)", async () => {
  await assert.rejects(
    () => rulesEngine().suggest(base),
    /not tuned yet/,
  );
});

test("tuned: a step-up signal lifts cheap -> strong", async () => {
  const engine = rulesEngine({ stepUpAfterFailedCommands: 1, stepUpAfterRepeatEdits: 3, cleanTurnsToStepDown: 2 });
  const advice = await engine.suggest({ ...base, activeSignals: ["failed-command x1"] });
  assert.equal(advice.tier, "strong");
  assert.match(advice.reason, /step-up/);
  assert.ok(advice.confidence > 0 && advice.confidence <= 1);
});

test("tuned: a clean run at strong steps down — but only after the clean-turn gate", async () => {
  const engine = rulesEngine({ stepUpAfterFailedCommands: 1, stepUpAfterRepeatEdits: 3, cleanTurnsToStepDown: 2 });
  const before = await engine.suggest({ ...base, current: "strong", cleanBreakOK: false });
  assert.equal(before.tier, "strong"); // not enough clean turns yet: hold
  const after = await engine.suggest({ ...base, current: "strong", cleanBreakOK: true });
  assert.equal(after.tier, "cheap");
});

test("tuned: holding the current tier is the default", async () => {
  const engine = rulesEngine({ stepUpAfterFailedCommands: 1, stepUpAfterRepeatEdits: 3, cleanTurnsToStepDown: 2 });
  const advice = await engine.suggest(base);
  assert.equal(advice.tier, "cheap");
  assert.match(advice.reason, /hold/);
});
