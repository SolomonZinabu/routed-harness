# CLAIMS — every claim, and where its evidence lives

Each claim names the artifact that proves it. `python eval/oracle_check.py --claims RESULTS.md`
re-derives the numeric ones offline; a claim without evidence does not appear here.

| # | Claim | Evidence |
|---|---|---|
| 1 | The pool is exactly two models: glm-5.3 (strong, direct z.ai) and qwen/qwen3-30b-a3b (cheap, via OpenRouter); list-price ratio 0.697/0.12 = **5.81×** (≥ 3× rule) | `prices/providers.json` (sourceUrl + sourceDate per entry; poolHistory records why the cheap side moved off gemini-2.5-flash-lite) |
| 2 | PREDICTIONS.md was committed **before any held-out run existed** | git history: PREDICTIONS.md in the interim commits (9–10 Dec); HELDOUT.md landed 11 Dec (`9522b3e`); the first held-out run artifacts are timestamped after both |
| 3 | HELDOUT.md is the tutor's list, unchanged | commit `9522b3e` adds it verbatim (five ids + attribution line) |
| 4 | Tuning never touched a held-out id | `eval/guard.py` — `--check-config` on every tuning config returns clear; on config-best.yaml it BLOCKS all five ids (run transcript in repo history) |
| 5 | A model change takes effect at the next LLM call | **VERIFIED BY RUN**: verify-best2 (`traces/verify-best2__*.jsonl`) — six `model_change` session events (`routed-cheap qwen/qwen3-30b-a3b` ↔ `harbor-endpoint glm-5.3`), tier sequence across 12 decisions |
| 6 | Every decision is priced before the switch and reconciled with provider-reported usage after | decision records: `estimate` (stayCost/switchCost/paysImmediately) + `actualUsage` on every record (39/39 smoke-best1, 34 tuning-best1, 12 verify-best2) |
| 7 | The rules engine uses no LLM anywhere | `plugin/src/engines/rules.ts` — pure threshold logic; refuses to advise on unset thresholds (unit-tested) |
| 7a | The Jev engine's answers are hard-validated: a malformed classifier reply throws and the tier holds | `plugin/src/engines/jev.ts` + `engines/jevProbe.ts` (strict-JSON probe) + `plugin/test/jevprobe.test.ts` (valid/fenced/HTTP-error/non-JSON cases) |
| 8 | The policy floors beat engine advice: sensitive paths force strong; warm cache defers step-downs | `plugin/test/floors.test.ts` (unit tests) + tuning-best1's run: engine advised cheap 33×, floor deferred 33× |
| 9 | The brief's 3,000-vs-15,000 anchor on a 60k prefix is what the estimator computes | `plugin/test/estimator.test.ts` |
| 10 | A compaction is treated as a cache reset | `plugin/test/conversation.test.ts` |
| 11 | Every figure in RESULTS.md is re-derivable offline from committed artifacts | `eval/oracle_check.py --claims RESULTS.md` — prints MATCH/DIFFERS per tagged claim, exit 1 on any DIFFERS; calls no model |
| 12 | All failures are reported, not hidden | `FAILURES.md` — each row cites its run directory under `jobs/` |
| 13 | The predictions were scored: Brier **0.2958** from the frozen PREDICTIONS.md probabilities (0.65/0.45/0.75) and the outcomes scored by the checks pre-committed there | `FAILURES.md` "Predicted failures — scored" (computation shown; PREDICTIONS.md itself untouched since the interim commits) |
| 14 | Every task ends with a receipt: model mix, spend, cache hit rate, and the pinned-strong counterfactual **labelled an estimate** | `plugin/src/index.ts` `buildReceipt()` + the `agent_settled` handler (writes routed-receipt.json); unit-tested in `plugin/test/receipt.test.ts` |

## Honest negatives (claims we deliberately do NOT make)

- We do not claim Best beats A on reward or cost on this five-task sample; RESULTS.md reports
  what happened, including if Best ≡ A under the warm-cache policy.
- We do not claim the Jev engine ran in the reported runs; rules is the reported engine
  (see KNOWN_GAPS).
- We do not claim measured cache TTLs; providers publish none, and our working value is
  stated as such.
