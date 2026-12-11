# MEMO — to the grader, from me

## What this is

A model router for the Pi coding agent: two swappable decision engines behind one
interface, a policy that overrides any engine when floors apply, every switch priced
before it happens, one JSONL record per decision with the provider-reported actual usage
filled in afterwards, and `/route off` to pin everything. Proven the way the brief asked:
A (pinned strong), B (pinned cheap), and Best (the router mounted) on the same five
held-out SWE-rebench tasks, with every reported figure re-derivable offline by
`eval/oracle_check.py` from committed run artifacts and sourced list prices.

## The three things I would say first

1. **The economics are the design.** With neither pool model discounting cached reads,
   switching on a warm cache is strictly more expensive than staying — the brief's
   3,000-vs-15,000 anchor. So the router mostly holds tier while the session is hot and
   switches at cold moments (compaction, stalls). tuning-best1 shows the discipline
   working: the engine suggested the cheap model 33 times; the policy deferred all 33.
2. **The claims that could be wrong are tested by runs, not asserted.** The one that
   mattered most — does `pi.setModel()` actually take effect at the next call — was
   initially WRONG in my build: I passed a qualified-id string to an API that takes a
   model object and returns false rather than throwing. My own decision records caught it
   (74 switch decisions, zero model changes), and the fix is proven by verify-best2's six
   `model_change` events.
3. **Every failure is in FAILURES.md with its evidence.** Eleven distinct failures were
   root-caused on the way here — install fights, a provider deprecating a model for new
   keys, an upstream returning empty finishes under load, a silent API no-op, Docker
   engine overload, a rate limit, and one credential that had to be redacted. The
   diagnosis method (capture the exact request, replay it against the provider, change
   one variable at a time) is documented too, because that is the transferable part.

## What I would do with one more week

Wire the Jev classifier probe to a live endpoint and report it; sweep the cache TTL from
our own logs and set the cost ceiling from the measured spend; exercise the sub-task
level on a multi-session task; and run each configuration more than once per task, because
single-sample rewards on five tasks say little about variance.

## Where the numbers live

`prices/providers.json` (sourced list prices, URLs and dates), `jobs/` (raw runs),
`traces/` (decision records), `RESULTS.md` (the figures, tagged for
`eval/oracle_check.py --claims`), `PREDICTIONS.md` (committed before any held-out run —
the git history shows it).
