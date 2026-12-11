# routed-harness

A model router for the [Pi coding agent](https://pi.dev): two decision engines behind one
interface, a policy a non-engineer can read, every switch priced before it happens, one JSONL
record per decision, and one command that turns it all off.

Built for TRP2 Week 1 (10 Academy) — Copperline's agent platform.

## Pinned versions

| Piece | Version |
|---|---|
| Pi | `@earendil-works/pi-coding-agent` **1.6.1** (npm, `--ignore-scripts`) |
| Harbor | **0.28.0** (pip `harbor`) — the SWE-rebench harness, Pi as an integrated agent |
| Node (host) | 26.x (Pi requires ≥22) |
| Docker | 28.x |

## Repository layout

| Path | What it is |
|---|---|
| `plugin/src/` | the router: `engines/` (rules + jev behind `engine.ts`), `floors.ts` (policy), `estimator.ts` (switch pricing), `signals.ts`, `conversation.ts`, `subtask.ts`, `traces.ts`, `index.ts` (the Pi extension) |
| `plugin/test/` | unit tests (`npm test` in `plugin/`) — the pure modules, incl. the brief's 3,000-vs-15,000 anchor |
| `policy/` | `policy.json` + `policy.schema.json` — the readable policy and its schema |
| `prices/` | `providers.json` — the model pool with sourced list prices |
| `eval/` | `routed_pi.py` (the Harbor agent), `guard.py`, `tuning.py`, `oracle_check.py`, `jobs/` (A/B/Best configs) |
| `runs/`, `traces/` | Harbor outputs and decision records for the reported runs |
| `PREDICTIONS.md` | failure probabilities — committed **before the first held-out run** (first committed with the interim on 9–10 Dec 2026; the commit history shows it predates every held-out run) |
| `interim/` | the Week 1 interim (Sim Hours world + scenarios), graded 76% |

## Install the plugin into the pinned Pi version

Inside a task container the extension is mounted by the Harbor agent
(`eval/routed_pi.py` → `--extension plugin/src/index.ts`); locally, for development:

```bash
cd plugin
npm install            # dev deps (typescript, @types/node)
npm run typecheck      # tsc --noEmit against Pi 1.6.1's shapes
npm test               # unit tests for the pure modules
```

## Run a configuration through Harbor on a list of task ids

```bash
# credentials (never committed): .env with ZAI_API_KEY, OPENROUTER_API_KEY, ROUTED_ENGINE=rules
set -a && source .env && set +a

# A — pinned strong model (glm-5.3 via z.ai)
harbor run -c eval/jobs/config-a.yaml

# B — pinned cheap model (qwen3-30b-a3b via OpenRouter; pool history in prices/providers.json)
harbor run -c eval/jobs/config-b.yaml

# Best — Pi with the router mounted (needs PYTHONPATH so harbor can import our agent)
PYTHONPATH=eval ROUTED_MOUNT=1 harbor run -c eval/jobs/config-best.yaml
```

Each config lists its task ids; the held-out ids live in `HELDOUT.md` (committed unchanged as
shared). `eval/guard.py` refuses to run a held-out id under a tuning config.

## Published package

The plugin itself (without the coursework artifacts) is published as a standalone package:
[github.com/SolomonZinabu/routed-pi](https://github.com/SolomonZinabu/routed-pi) — same
source, MIT license, usage documentation for running it outside this evaluation harness.

## Credit and own parts

The architecture follows the reference pattern shared by the course team (a `SafePi`-style
Harbor agent registering a virtual routed model and mounting the plugin via `--extension`).
All code in this repository is written for this submission; no third-party router code was
forked. List prices in `prices/providers.json` are sourced (URL + date recorded per entry).

## Verify every number

```bash
python eval/oracle_check.py
```

re-derives the figures in `RESULTS.md` from `runs/` + `traces/` + `prices/` offline — no model
is called. A number that cannot be re-derived does not appear in RESULTS.md.
