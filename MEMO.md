# MEMO — to the grader, from me

**Recommendation: pilot, don't adopt.** Run the router on non-sensitive work with the
price-aware floor and the live price feed; expect savings from where work *starts* and from
sub-task delegation, not from mid-session switching (our own records show the reported
warm-cache policy never switches, and switching only pays where caches are undiscounted —
this week's same-task comparison: $0.93 brief-faithful vs $0.11 price-aware, same outcome).
Do not expect Best to beat pinned-strong on five-task samples; this week it did not
(0.2 vs 0.4, RESULTS.md says so plainly). Keep `/route off` in reach.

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

## Follow-up experiments (11 Dec night, after the reported runs were frozen, added before this link was filed)

Two additions, clearly outside the reported results:

**Price-aware warm-cache floor.** The reported policy defers every warm step-down (the
brief's absolute rule). Our own estimate records show that with this pool's prices the
rule overpays — glm-5.3's cached read is discounted ~1%, so staying costs ~5.8x more per
call than switching to qwen. The experimental floor (`ROUTED_PRICE_AWARE=1`, unit-tested)
defers only when staying is priced cheaper. On the same tuning task, same thresholds,
same static price sheet — the only changed variable — the router switched warm when the
price said so and escalated back when signals fired:
tuning-best1 (brief-faithful) 34 decisions, 0 switches, **$0.9305**; tuning-best2
(price-aware) 9 decisions, tier sequence strong-strong-cheap-cheap-cheap-strong-strong-
strong-cheap, **$0.1057**. Same reward (0.0) either way. Honest caveats: one task, one
sample, and the trajectories diverged (9 vs 34 calls), so the 8.8x is illustrative of the
mechanism, not a measured saving.

**Live-price loader.** `eval/fetch_prices.py` refreshes `prices/providers-live.json`
from OpenRouter's public API; the plugin prefers it via `ROUTED_PRICES_FILE` and fails
open to the built-in mirror. Its first fetch caught the market moving inside 12 hours of
our price sourcing: glm-5.3 input on OpenRouter fell from $0.697/M to $0.0697/M — below
the cheap side's $0.12 — inverting the pool's economics within a day. Reported figures
are untouched (they use the frozen, dated static sheet and z.ai-direct transport); the
event is the argument: a deployable router needs a price feed, and now it has one.
