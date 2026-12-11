// The end-of-task receipt: model mix, spend, cache hit rate, and the
// pinned-strong counterfactual — which MUST be labelled an estimate.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReceipt } from "../src/index.ts";

const prices = {
  strong: { input: 0.7, output: 1.4, cachedRead: 0.689, cacheWritePremium: 1.0, cacheLifetimeMin: 5 },
  cheap: { input: 0.12, output: 0.5, cachedRead: 0.12, cacheWritePremium: 1.0, cacheLifetimeMin: 5 },
};
const usage = {
  strong: { input: 1_000, cached: 900, output: 200, calls: 4 },
  cheap: { input: 500, cached: 0, output: 100, calls: 2 },
};

test("receipt reports the model mix and per-side spend", () => {
  const r: any = buildReceipt(usage, prices);
  assert.deepEqual(r.modelMix, { strongCalls: 4, cheapCalls: 2 });
  assert.equal(r.spendUsd.strong, 1_000 * 0.7 + 900 * 0.689 + 200 * 1.4);
  assert.equal(r.spendUsd.cheap, 500 * 0.12 + 100 * 0.5);
  assert.equal(r.spendUsd.actual, r.spendUsd.strong + r.spendUsd.cheap);
});

test("the pinned-strong counterfactual prices the SAME usage at strong rates, labelled an estimate", () => {
  const r: any = buildReceipt(usage, prices);
  const totalInput = 1_000 + 500;
  const totalCached = 900 + 0;
  const totalOut = 200 + 100;
  const expected = (totalInput - totalCached) * 0.7 + totalCached * 0.689 + totalOut * 1.4;
  assert.equal(r.counterfactualPinnedStrongUsd.estimate, true); // labelled
  assert.equal(r.counterfactualPinnedStrongUsd.value, expected);
});

test("cache hit rate is cached share of input, null when nothing was read", () => {
  const r: any = buildReceipt(usage, prices);
  assert.equal(r.cacheHitRate, 900 / 1_500);
  const empty: any = buildReceipt(
    { strong: { input: 0, cached: 0, output: 0, calls: 0 }, cheap: { input: 0, cached: 0, output: 0, calls: 0 } },
    prices,
  );
  assert.equal(empty.cacheHitRate, null);
});
