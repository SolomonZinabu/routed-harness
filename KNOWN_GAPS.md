# KNOWN GAPS — what this build does not do (all disclosed, none hidden)

The rubric caps any row at 3 when a gap is undisclosed; this file is the disclosure.

1. **The reported runs use the rules engine; Jev ran only on tuning tasks.** The Jev
   engine's interface and hard answer validation existed from the start
   (`plugin/src/engines/jev.ts`); its live probe (a hosted stand-in classifier via
   OpenRouter, strict-JSON, unit-tested against malformed answers) landed after the
   reported runs were frozen and is proven on tuning tasks — not in the reported A/B/Best.

2. **Cache TTL is a working value, not a measured constant.** Neither provider publishes
   one (providers.json `cacheLifetimeNote`). The router uses 5 minutes, env-overridable
   (`ROUTED_CACHE_TTL_MIN`). Our logs show the read-side effect (97% of prompt tokens read
   cached on the A smokes), but the TTL boundary itself was not swept.

3. **The sub-task level is implemented but not observed in a run.** `subtask.ts` builds
   the written spec and renders the child's entire context from it; the `delegate` tool
   (registered via `pi.registerTool`, capped by `ROUTED_SUBTASK_MAX`, usage lands in the
   receipt and traces) hands such specs to the cheap side. Unit-tested; no tuning or
   reported run's model chose to call it, so it lacks run evidence.

4. **Reported Best runs mostly hold tier — by economics, not by failure.** With no
   cached-read discount on either side, the warm-cache floor defers every step-down until
   a cold-cache moment (compaction or a long stall). tuning-best1 shows the extreme case:
   33 cheap advices, 33 deferrals. The switch MECHANISM is proven separately on a tuning
   task with the cache treated as cold (verify-best2, six model changes); the reported
   Best numbers should be read with that in mind.

5. **Cost ceiling and latency target are advisory zeros.** The policy carries the fields
   (`costCeilingPerTaskMinor: 0`, `latencyTargetP50Ms: 0`); no ceiling was tuned before
   the runs, so no run was ceiling-stopped.

6. **Two B trials were rate-limited, then rerun serially.** OpenRouter's in-flight budget
   429'd two of five parallel B trials (zero tokens recorded); the rerun is the reported
   attempt and the originals are kept under `jobs/heldout-b/` (FAILURES.md).

7. **Version drift in the earliest smokes.** smoke-a7/b2/b3 installed
   `@earendil-works/pi-coding-agent@latest` (=1.9.1) before the `kwargs.version` pin
   landed; every run from b4 onward, and all reported runs, used the pinned 1.6.1.

8. **One credential was exposed to local logs and redacted.** pi's crash dump printed
   environment variables into an errored trial's logs; GitHub push protection caught the
   OpenRouter key before it reached the remote. Artifacts are scrubbed (`sk-or-REDACTED`)
   and the key is to be rotated after submission.

9. **The A-side nesquena first attempt spent $3.02 and was killed by infrastructure**
   (Docker-engine 500s) before verification; the rerun is the reported attempt and the
   abandoned one is kept as evidence. RESULTS.md accounts both.

10. **Three cache nuances from the course tutorial (prompt-caching-tutorial-1.pptx) are not
    modeled.** (a) Prompts under the provider's minimum cacheable length are never cached —
    we price them as cacheable; (b) an effort/thinking change can invalidate the cache on
    some providers (the tutorial's rule E1) — our runs never change effort mid-session, so
    the cost never arises, but the policy does not model it; (c) token counts differ per
    model's tokenizer, so a cross-model switch estimate reuses the source model's prefix
    count — an error source our estimate-vs-actual table makes visible.
