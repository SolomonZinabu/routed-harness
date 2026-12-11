# DESIGN — the routed harness

Two pages, as the brief asks. Everything here is checkable against the code and, where runs
exist, against `traces/`.

## The engines and their shared interface

Both engines implement `plugin/src/engine.ts`: `suggest(Features) → Advice`, where Features is
the session's signals (calls so far, current tier, last edit failed, edits so far, active
step-up signals, prompt-token estimate) and Advice is a tier, an effort, a confidence 0–1 and a
one-sentence reason. They are swappable without touching the policy: `ROUTED_ENGINE` selects.

- **rules** (`engines/rules.ts`) — no LLM. Deterministic thresholds on the signals. It refuses
  to advise until tuned (thresholds from tuning runs, not guesses).
- **jev** (`engines/jev.ts`) — a hosted classifier asked one A/B question built from the same
  Features. Its answer is validated hard (stop reason, valid choice, confidence in range); an
  invalid answer throws and the run falls back to holding the current tier. The probe
  (`engines/jevProbe.ts`) asks a hosted stand-in via OpenRouter with a strict-JSON prompt and
  maps the reply into the validated shape; it landed after the reported runs froze, so rules
  is the reported engine and jev is proven on tuning tasks.

The engine only advises. `floors.ts` decides: sensitive paths floor to strong; a step-down on a
warm cache is deferred; everything else passes through. The policy triple
(`policy/policy.json` ↔ `POLICY.md` ↔ `floors.ts`) is kept in sync, and `floors.test.ts` pins
the behaviour.

## The routing levels and the context each receives

1. **Between LLM calls in a session** — the extension decides after each assistant message,
   from that session's signals; the whole conversation is the context.
2. **Sub-tasks** (`subtask.ts`) — a fresh context started from a written spec (goal,
   constraints, knowns, acceptance), not the parent's history. The spec is the only place
   where we assemble context; everywhere else Pi's context management is left alone.

## The switch-cost model

`estimator.ts`, per provider, from `prices/providers.json` (sourced list prices):
staying on a warm cache costs `prefix × cachedRead`; after the cache lifetime it is `prefix ×
input`. Switching costs `prefix × target.input × target.writePremium`. The brief's anchor
(the 3,000 vs 15,000 token-equivalents on a 60k prefix) is a unit test. Every decision record
carries the estimate; after the call, the provider-reported usage (input / cached read /
cache write / output) is recorded against it, so estimate error is measurable and reported.
Cache economics our prices reveal: z.ai's glm-5.3 reads cached tokens at ~0.99× input and the
qwen side publishes no cached-read discount via OpenRouter — neither side rewards a warm cache
on reads, so holding tier while warm is cheap and switching is comparatively less penalized
than a discounting pool would make it.

## What each switch loses; compaction

Pi drops the previous model's thinking blocks after a switch (brief, Context integrity), and
providers differ in tool/reasoning formatting — the model switch itself is the loss point,
which is why the policy refuses warm-cache step-downs. `conversation.ts` treats a compaction
as the cache reset it is: `session_compact` sets the cache age to infinite, so the next
decision prices a cold start (the one moment switching is cheap).

## Does a model change take effect at the next LLM call?

**Claim: yes - via `pi.setModel()` from the extension, the new model serves the next provider
request. VERIFIED BY RUN** (verify-best2, tuning task HKUDS__nanobot-4274, cache treated as
cold so the warm-cache floor permits switches): 12 decision records whose tier sequence is
`strong->cheap->cheap->...->strong->...->cheap`, **six `model_change` session events**
(`routed-cheap qwen/qwen3-30b-a3b` <-> `harbor-endpoint glm-5.3`), each switch decided by the
engine+policy and priced by the estimator before setModel was called. The first attempt
(verify-best1) had passed a qualified-id STRING to `pi.setModel` - a silent no-op (74
decisions, zero model changes) because the API takes a model object from
`ctx.modelRegistry.find()`, is awaited, and returns false rather than throwing; the decision
records caught it, and the fix is commit `6bcd87c`. The reported Best runs keep the honest
warm-cache policy, where switches fire only at cold-cache moments (compaction or a stall).

## Known simplifications

The strong side is called direct (z.ai); the cheap side rides OpenRouter as transport. The pool's
cheap model is qwen3-30b-a3b after two recorded failures on the original gemini-2.5-flash-lite
plan (Google's direct endpoint 404s it for new keys; its OpenRouter route intermittently returned
empty finishes on large agent payloads — FAILURES.md carries both). List prices are OpenRouter's
own, so the transport adds no number. Static list prices (real ones are live sheets); the prefix
size is an estimate until the provider reports actuals (estimate error is logged per call, as the
reference build does).
