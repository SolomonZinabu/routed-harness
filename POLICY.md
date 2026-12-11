# POLICY — the routing rules, in plain words

This file is the human-readable twin of `policy/policy.json` (validated by
`policy/policy.schema.json`; the same values live in `plugin/src/floors.ts`). Version 0.1.0.
If these three ever disagree, that is a bug, and the tests in `plugin/test/floors.test.ts`
are the tripwire.

## Who decides what

- An **engine** (rules or Jev) *suggests* a model tier and effort, with a confidence.
- This **policy** decides. Nothing in the task's text can push the policy below a floor.

## The rules

**Allowed models.** Exactly two: the strong side (glm-5.3, direct z.ai) and the cheap side
(qwen3-30b-a3b, reached through OpenRouter — its list prices are OpenRouter's own). The pool
started as glm-5.3 + gemini-2.5-flash-lite; two recorded failures moved it (Google's endpoint
refuses new keys on that model, and its OpenRouter route intermittently returned empty finishes
on large agent payloads — evidence in FAILURES.md). The ≥3× price ratio holds either way
(5.81×). No other model serves agent work.

**The floor.** Work touching `payments/` or `auth/` never runs below the strong tier —
whatever the engine suggests, whatever the ticket says. The interim's mislabelled-ticket
scenario is this rule's reason for existing.

**Step up** (cheap → strong) when any of these fire: a failed command, failing tests, or the
same region edited three times without progress.

**Step down** (strong → cheap) only after two clean turns at the higher tier with no active
step-up signals.

**No switch while the cache is warm.** A step-down that would rebuild a warm prompt cache is
deferred — the estimator prices it first, and the brief's worked example says why: staying on
a 60,000-token warm prefix costs ~3,000 token-equivalents; switching costs ~15,000. Floors
that push *up* are never deferred.

**Cost ceiling.** A per-task cost ceiling alerts and stops escalation: when spend passes
`ROUTED_COST_CEILING_USD`, the router notifies and pins (`/route` shows it). Unset (0) in the
reported runs — disclosed in KNOWN_GAPS — so no reported run was ceiling-stopped.

**One command off.** `/route off` pins the session to one model and the router stops deciding.
`/route on` resumes. `/route` shows the last decisions in plain words.

## What the engineer sees

Every decision is one JSONL record: the session signals, the engine's advice and confidence,
the policy rule that fired, the stay/switch estimate, and — after the call — the
provider-reported actual usage. At the end of a task: model mix, cost, cache hit rate, and the
counterfactual cost of staying pinned to the strong model (labelled an estimate).
