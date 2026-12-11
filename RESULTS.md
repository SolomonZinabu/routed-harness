# RESULTS — A / B / Best on the five held-out tasks

Every figure on this page is re-derived offline by `python eval/oracle_check.py --claims RESULTS.md`
from the committed run artifacts (`jobs/`) and the sourced list prices (`prices/providers.json`).
The `<!-- oracle:… -->` tags are what the checker reads. No model is called by the checker.
Task ids are the shared held-out list (HELDOUT.md, committed unchanged as shared).

## The five tasks

nesquena__hermes-webui-330_interface · pyinfra-dev__pyinfra-1679_interface ·
copier-org__copier-2646 · olofk__fusesoc-776_interface · sigma67__ytmusicapi-909_interface
(dataset swe-rebench/swe-rebench-leaderboard, addressed as `swe-rebench/<id>`).

## Configuration results

| config | model | mean reward | total cost (all spend) |
|---|---|---|---|
| **A** — pinned strong | glm-5.3 (z.ai direct) | 0.400 (2/5) | $12.1231 <!-- oracle:a_reward=0.400 --> <!-- oracle:a_cost=12.1231 --> |
| **B** — pinned cheap | qwen/qwen3-30b-a3b (OpenRouter) | 0.000 (0/5) | $0.0063 <!-- oracle:b_reward=0.000 --> <!-- oracle:b_cost=0.0063 --> |
| **Best** — router mounted | glm-5.3 ⇄ qwen3-30b-a3b | 0.200 (1/5) | $5.0091 <!-- oracle:best_reward=0.200 --> <!-- oracle:best_cost=5.0091 --> |

Costs are **all spend across every attempt**, including infra-killed ones, because the money
was spent: A's $12.12 includes $3.06 from two attempts that Docker-engine failures killed
before verification (their clean solo reruns are the reported rewards). Per reported attempt
only, A = $9.06.

Runs feeding these figures: `jobs/heldout-a` + `jobs/heldout-a-fix` (A),
`jobs/heldout-b` + `jobs/heldout-b-fix` (B), `jobs/heldout-best` + `jobs/heldout-best-fix`
(Best) — the `-fix` dirs are the solo/serial reruns of infra-killed trials, described under
"Attempts and integrity".

## Per-task detail (reported attempts)

| task | A | B | Best |
|---|---|---|---|
| copier-org__copier-2646 | **1.0** · $0.56 | 0.0 · $0.0010 | 0.0 · $1.2194 (agent timeout after 3h10m) |
| olofk__fusesoc-776_interface | **1.0** · $1.56 | 0.0 · $0.0025 | **1.0** · $0.8531 |
| pyinfra-dev__pyinfra-1679_interface | 0.0 · $0.31 | 0.0 · $0.0010 | 0.0 · $0.4797 |
| nesquena__hermes-webui-330_interface | 0.0 · $5.15 | 0.0 · $0.0009 | 0.0 · $1.8749 |
| sigma67__ytmusicapi-909_interface | 0.0 · $1.48 | 0.0 · $0.0009 | 0.0 · $0.5820 |

## What the router actually did (Best)

232 decision records across the five reported attempts (`traces/heldout-best*`), every one
filled with provider-reported actual usage afterwards. **Zero switches fired**: the rules
engine advised the cheap tier 56+ times and the warm-cache floor deferred every one — with
no cached-read discount on either pool model, switching mid-session on a warm cache is
exactly the 3,000-vs-15,000 trade the brief's anchor describes, so holding is the economical
choice. The switch mechanism itself is proven on a tuning task (verify-best2: six
`model_change` events, tier alternating; CLAIMS.md #5).

Reading the table honestly: on this five-task sample Best did **not** beat A — it solved
fusesoc at 45% lower cost than A's attempt, lost copier to a 3-hour timeout A's attempt
didn't hit, and scored 0.2 vs A's 0.4. With the router holding tier, Best ≈ A plus run
variance, and the variance went against it here. The counterfactual "Best's usage priced at
A's pinned model" is trivially ≈ Best's own cost this week, since no call rode the cheap
side in the reported runs — a fact, not a claim of savings.

## Cost per passed task

Recomputed from the totals above and the passes shown in the per-task table:
A = $12.1231 / 2 = **$6.0616** per passed task all-spend ($9.0649 / 2 = $4.5325 on reported
attempts); B passed nothing, so cost-per-passed is undefined (total $0.0063);
Best = $5.0091 / 1 = **$5.0091**. These lines exist so the arithmetic is checkable at a glance.

## Estimates vs what the provider actually reported

Every switch decision carries a priced estimate before `pi.setModel` runs, and the next
record's `actualUsage` shows what the target provider really charged. The reported Best
runs switched zero times, so the comparison below quotes the switch-bearing follow-up runs
(computed from `traces/verify-best2__*.jsonl` and `traces/tuning-best2-priceaware__*.jsonl`;
actual = next record's usage priced at the target's list prices):

| run | switch | est. stay | est. switch | actual next call | actual > est. stay |
|---|---|---|---|---|---|
| verify-best2 | #1 →cheap | $0.001012 | $0.000176 | **$0.001264** | yes |
| verify-best2 | #6 →strong | $0.001373 | $0.007973 | **$0.009351** | yes |
| verify-best2 | #7 →cheap | $0.007923 | $0.001380 | $0.001985 | no |
| verify-best2 | #10 →strong | $0.001709 | $0.009927 | **$0.011930** | yes |
| verify-best2 | #11 →cheap | $0.009926 | $0.001729 | $0.002142 | no |
| tuning-best2 | #2 →cheap | $0.005025 | $0.000875 | $0.002200 | no |
| tuning-best2 | #5 →strong | $0.001784 | $0.010362 | **$0.006621** | yes |
| tuning-best2 | #8 →cheap | $0.013350 | $0.002325 | $0.002301 | no |

Read honestly: step-DOWN estimates were conservative (actuals came in under the stay
estimate in 4 of 5 cheap switches); step-UP actuals exceeded the stay estimate in all three
cases — escalation costs more than staying, which is the point of escalating only on
signals. The one warm-session overpayment this table proves (#1) is scored in FAILURES.md
as predicted-failure #1, occurred.

## Attempts and integrity

- A: nesquena and sigma67 each have an infra-killed first attempt (Docker-engine 500s;
  kept under `jobs/heldout-a/`) and a clean solo rerun (reported).
- B: nesquena and olofk each have a rate-limited first attempt (OpenRouter in-flight 429,
  zero tokens; kept under `jobs/heldout-b/`) and a serial rerun (reported).
- Best: copier's first attempt died to a Docker Desktop engine restart before the agent
  ran; the rerun (3h10m, timeout, 61 complete decision records) is reported. A third
  attempt was not run — a rerun after a legitimate completed timeout would be
  cherry-picking.
- PREDICTIONS.md was committed before any held-out run existed (git history proves it).
- Tuning ran only on non-held-out tasks; `eval/guard.py` blocks any held-out id in a
  tuning config (all five ids, verified).

```text
$ python eval/oracle_check.py --claims RESULTS.md
6 claims match, 0 differ.
No model was called.
```
