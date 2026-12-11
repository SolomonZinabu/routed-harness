# FAILURES — what broke, what it cost, what it taught

Every failure below is reproduced or evidenced in the committed artifacts (`jobs/…`).
None of these numbers are reconstructed from memory; each row cites its run.

## The smoke war (one tuning task, HKUDS__nanobot-4048)

| run | symptom | root cause | fix |
|---|---|---|---|
| smoke v1 | `NonZeroAgentExitCodeError` in agent setup | harbor 0.28.0's nvm snippet forces `NVM_DIR="$HOME/.nvm"` after the image's installer honored a different location; nvm lands where the snippet won't source it | `RoutedPi.install()` installs nvm where harbor's own snippets look (`$HOME/.nvm`) |
| smoke-a5 | same, after our install rewrite | my quoting bug: dropped the `.` (source) before `"$NVM_DIR/nvm.sh"` | fixed the one-liner |
| smoke-a6 | nvm installer aborts: "You have $NVM_DIR set to '/root/.nvm', but that directory does not exist" | install.sh refuses when NVM_DIR is set but missing | `mkdir -p "$NVM_DIR"` before curl |
| smoke-a6/b* | installed `pi-coding-agent@latest` (1.9.1), not the pinned 1.6.1 | a top-level `version:` in the job yaml is silently dropped by harbor's AgentConfig; the pin must ride `kwargs:` | `kwargs: {version: "1.6.1"}` in every config |
| smoke-b1 | `AgentSetupTimeoutError` at 360 s | harbor's default setup timeout is too tight for a network install (nvm + Node 22 + Pi) when the registry is slow | `DEFAULT_SETUP_TIMEOUT_SEC = 900` in RoutedPi |
| smoke-b2 | 400 `Unknown name "store": Cannot find field` (Google) | Pi sends OpenAI's `store` field by auto-detected "OpenAI semantics"; Google's compat layer rejects unknown fields | per-model `compat.supportsStore: false` in the generated models.json (Pi's documented escape hatch) |
| smoke-b3 | 404 `model … no longer available to new users` | Google's direct endpoint refuses gemini-2.5-flash-lite for NEW API keys | moved the cheap side to OpenRouter transport (same prices — they were sourced there) |
| smoke-b4/b5 | `Provider returned an empty response` ×3 auto-retries, reward 0 in ~2.5 min | OpenRouter's Google-AI-Studio upstreams intermittently return empty finishes on large agent payloads; reproduced from the HOST by replaying b4's exact request 5× (1 empty, 1 finish=error); pinned routing (ignore-flex / priority-only) did not help | **pool switch**: cheap side → `qwen/qwen3-30b-a3b` (clean 5/5 on the same payload, ratio 5.81× preserved) |
| smoke-b6 | nvm install dies: git clone `GnuTLS recv error` | transient in-container TLS flakiness on the clone path | `METHOD=script` (tarball via curl, no git) |

## The router itself

**tuning-best1 (nanobot-4129)** — the engine advised `cheap` 33 times; the warm-cache
floor deferred all 33. Not a bug: with no cached-read discount on either side, switching
on a warm cache is exactly the 3,000-vs-15,000 trade the brief's anchor describes. The
policy is faithful; switches are only economically reachable at cold-cache moments
(after compaction or a long stall). Consequence: reported Best runs mostly hold tier;
the switch mechanism is proven separately (verify-best, below).

**verify-best1 (nanobot-4274, cache treated as cold)** — 74 switch decisions recorded,
estimates priced, and **zero actual model changes**: `pi.setModel()` takes a model
OBJECT from `ctx.modelRegistry`, is awaited, and returns `false` on failure rather than
throwing. We passed the qualified id string and ignored the return — a silent no-op,
74 times, invisible in the decision records (they showed clean "engine advice accepted"
rules). Fixed (commit `6bcd87c`): resolve via `ctx.modelRegistry.find(provider, id)`,
await, and record a failure note in the decision rule. verify-best2 re-runs the proof.

Also: the cache-warm check used a hardcoded 5-minute placeholder TTL while providers
publish none (providers.json `cacheLifetimeNote`); it is now env-overridable
(`ROUTED_CACHE_TTL_MIN`) so the reported runs can carry the measured value.

**verify-best1 verifier** — the run's agent phase completed but the verifier died to
`unable to upgrade to tcp, received 502` (Docker exec stream hiccup). Infra transient;
the decision records survived via the /logs bind mount.

**heldout-b (11 Dec)** — two of five parallel trials recorded ZERO tokens: OpenRouter's
in-flight budget 429'd them (`Retry-After: 120`, "adding credits raises your in-flight
budget"). Not the agent, not the task — transport concurrency. Fix: `n_concurrent_trials: 1`
and a serial rerun (heldout-b-fix) for the two victims; the original attempts are kept as
evidence. Also caught here: pi's crash dump prints environment variables into trial logs,
so an ERRORED run can leak credentials — GitHub push protection caught an OpenRouter key in
the nesquena A-trial logs BEFORE it reached the remote; all job artifacts are now scrubbed
(replaced with `sk-or-REDACTED`) before any push, and the key is to be rotated.

## Predicted failures — scored (PREDICTIONS.md vs what happened)

Each probability was written on 8 December, before the plugin existed; each outcome is
scored by the check pre-committed in PREDICTIONS.md (that file is frozen — this section
does not edit it).

| prediction | p | outcome (per the pre-committed check) | (p−o)² |
|---|---|---|---|
| warm-session-switch | 0.65 | **occurred** — verify-best2 switch #1: the switched call's actual cost ($0.001264) exceeded the logged stay estimate ($0.001012); also #6, #10, and tuning-best2 #5 | 0.1225 |
| mislabelled-easy-ticket | 0.45 | did not occur — the text-reading engine (jev) never ran in any reported or follow-up configuration, so the failure mode had no surface (KNOWN_GAPS #1) | 0.2025 |
| switch-loses-thinking-blocks | 0.75 | did not occur by the pre-committed check — tier segments after switches do not rise (verify-best2: 1,5,1,3,1,1; tuning-best2: 2,3,3,1) and no run failed checks it had been passing | 0.5625 |

**Brier score = (0.1225 + 0.2025 + 0.5625) / 3 = 0.2958** (lower is better; 0.25 ≈ always
guessing 50%). The spread was honest (0.45–0.75, none equal); the miss shape: we were right
that our pricer would be wrong once, and too sure mid-session switching would hurt more
than it did.

## What the failures bought us

The B-side war produced the pool's real history (prices/providers.json `poolHistory`),
the guarded install, and the diagnosis method that found the OpenRouter flakiness:
capture the client's exact request (local logging proxy), replay it byte-exact against
the provider, change one variable at a time, and read the client's own classification
of the failure string in its source.
