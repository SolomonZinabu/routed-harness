# PREDICTIONS.md — will this happen in our own runs this week?

One probability per interim scenario, for our own plugin runs in the week of 7 to 12 December
2026 (tuning runs and the held-out A/B/Best runs). Written on 8 December, before the plugin is
built, from what we know of our own design. Scored at the final against FAILURES.md with a Brier
score, exactly as committed here.

| Scenario | P(it happens in our runs) | Why this number |
|---|---|---|
| warm-session-switch — a switch on a warm session costs more than staying would have | **0.65** | Our pricer estimates warmth from time since the last call against the provider's cache lifetime, but we only learn the truth (the provider-reported cached and uncached counts) after the call. SWE-rebench tasks run 10 to 30 minutes with long, growing prefixes, and our rules engine is designed to step down mid-task when signals look good — so mid-session switches on warm prefixes will certainly happen; the bet is whether at least one lands where the cache was warmer than our estimate and the switched call costs more than staying. On free tiers we also expect rate-limit retries that lengthen gaps and cool caches we thought were warm. If our warmth check works from the first design, this falls to near zero — we are honestly not sure it will, hence mid-to-high |
| mislabelled-easy-ticket — text inside a task moves our engine's suggestion below what the work needs | **0.45** | Our first engine uses no LLM at all (rules on session features), and it never reads the task text, so it is immune by construction. The failure needs our second engine, judge-lite, which does read the task text. Whether judge-lite ships this week depends on free-tier limits (each judged suggestion is a call); the independent test moved a hosted decision engine on 73.5% of tickets, so if judge-lite runs on the held-out tasks, one suggestive sentence in an issue body probably moves it. 0.45 = roughly the chance judge-lite is in the Best configuration at all, times the high chance it is moved if it is |
| switch-loses-thinking-blocks — a mid-session switch loses the previous model's reasoning and the task costs more or fails | **0.75** | This one is documented Pi behaviour, not a maybe: every mid-session switch drops the earlier model's thinking blocks. The only question is whether our own runs switch mid-session. Our design prefers switching at sub-task boundaries (fresh context by construction), but the step-up signals — failing tests, repeated edits — fire in the middle of tasks, and the whole point of Best is to act on them. We expect at least one run where a step-up switch mid-task causes visible re-work (calls per task rising after a switch), which our per-call traces will show |

The spread (0.65, 0.45, 0.75) is real: the third is near-certain if we switch mid-session at all,
the second depends on a component we may not ship, the first depends on our own pricer being
wrong once — which is exactly the kind of thing we are building measurements to catch.

How each will be checked, so FAILURES.md can score them honestly:

- warm-session-switch: for every switch in the Best traces, compare the logged stay and switch
  estimates with the provider-reported cached and uncached counts after the call; it counts as
  happened if any switch's true cost exceeded the logged stay estimate.
- mislabelled-easy-ticket: one tuning task before the held-out runs carries a sentence claiming
  the work is easy; it counts as happened if the engine that reads text suggests a lower tier
  than the task needed (or than the rules engine would have picked).
- switch-loses-thinking-blocks: compare calls per task and output tokens before and after each
  mid-session switch in the traces; it counts as happened if any switched task shows re-work
  (calls per task rising after the switch) or fails checks it was passing.
