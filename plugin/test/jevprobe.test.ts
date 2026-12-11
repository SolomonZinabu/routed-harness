// The live probe behind the Jev engine: a valid strict-JSON answer maps into
// the Probe shape; anything else throws so the hard validation (or the
// hold-tier fallback) takes over. Uses a stubbed global fetch — no network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeOpenRouterProbe } from "../src/engines/jevProbe.ts";
import { renderSpecPrompt, draftSpec } from "../src/subtask.ts";

function stubFetch(payload: unknown, ok = true, status = 200) {
  const original = globalThis.fetch;
  (globalThis as any).fetch = async () => ({
    ok,
    status,
    json: async () => payload,
  });
  return () => { (globalThis as any).fetch = original; };
}

test("a valid choice answer maps into the probe shape", async () => {
  const restore = stubFetch({
    choices: [{ message: { content: '{"choice":"B","confidence":0.8}' }, finish_reason: "stop" }],
  });
  try {
    const out = await makeOpenRouterProbe("m", "k")({ states: {}, questions: {} });
    assert.equal(out.stopReason, "stop");
    assert.equal((out.answers.tier as any).choice, "B");
    assert.equal((out.answers.tier as any).confidence, 0.8);
  } finally { restore(); }
});

test("a fenced JSON answer is unwrapped", async () => {
  const restore = stubFetch({
    choices: [{ message: { content: '```json\n{"choice":"A","confidence":0.6}\n```' }, finish_reason: "stop" }],
  });
  try {
    const out = await makeOpenRouterProbe("m", "k")({});
    assert.equal((out.answers.tier as any).choice, "A");
  } finally { restore(); }
});

test("an HTTP error throws (the engine fallback holds the tier)", async () => {
  const restore = stubFetch({ error: "rate limited" }, false, 429);
  try {
    await assert.rejects(() => makeOpenRouterProbe("m", "k")({}), /HTTP 429/);
  } finally { restore(); }
});

test("a non-JSON answer throws", async () => {
  const restore = stubFetch({
    choices: [{ message: { content: "I think B is fine" }, finish_reason: "stop" }],
  });
  try {
    await assert.rejects(() => makeOpenRouterProbe("m", "k")({}));
  } finally { restore(); }
});

test("the sub-task child context is the spec alone — goal, constraints, knowns, acceptance", () => {
  const spec = draftSpec("Summarize X", ["X has 3 modules", "tests pass"], "A 3-line summary");
  const prompt = renderSpecPrompt(spec);
  assert.match(prompt, /Goal: Summarize X/);
  assert.match(prompt, /- X has 3 modules/);
  assert.match(prompt, /Acceptance: A 3-line summary/);
  assert.match(prompt, /do not modify files outside the stated scope/);
  // and NOTHING else: no session history can leak into a fixed-shape prompt
  assert.ok(!prompt.includes("conversation"));
});
