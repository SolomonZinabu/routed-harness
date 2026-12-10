// Signals: the run's own evidence for stepping up, and the explicit rule for
// stepping back down. The interim's scenarios named these; the plugin lives them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSignals, shouldStepDown, type SignalState } from "../src/signals.ts";

const clean: SignalState = {
  failedCommandsInARow: 0, failingTests: false, sameRegionEdits: 0,
  turnsWithoutProgress: 0, cleanTurnsAtHighTier: 0,
};

test("a clean run raises no signals", () => {
  assert.deepEqual(activeSignals(clean), []);
});

test("a failed command and failing tests both fire step-up signals", () => {
  const s = { ...clean, failedCommandsInARow: 1, failingTests: true };
  const fired = activeSignals(s);
  assert.ok(fired.includes("failed-command x1"));
  assert.ok(fired.includes("failing-tests"));
});

test("a single edit to the same region is not yet a repeat-edit signal", () => {
  assert.deepEqual(activeSignals({ ...clean, sameRegionEdits: 2 }), []);
  assert.deepEqual(activeSignals({ ...clean, sameRegionEdits: 3 }), ["repeat-edits x3"]);
});

test("step-down needs two clean turns AND no active signals", () => {
  assert.equal(shouldStepDown({ ...clean, cleanTurnsAtHighTier: 1 }), false);
  assert.equal(shouldStepDown({ ...clean, cleanTurnsAtHighTier: 2 }), true);
  assert.equal(
    shouldStepDown({ ...clean, cleanTurnsAtHighTier: 5, failedCommandsInARow: 1 }),
    false,
  );
});
