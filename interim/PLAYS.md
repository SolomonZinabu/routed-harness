# PLAYS — Week 1 Interim

What was actually played, by whom, with what results. Nothing here is invented; where a play
did not happen before the deadline, this file says so.

## The baseline agent

The baseline play of each incident is the **admission run itself**: when a scenario is Checked,
the Sim Hours engine pages a baseline solver through it (this is the run whose failures we debugged
all evening — its messages say "when the solver is paged"), replays the sealed oracle trajectory
five times, and requires the fix checks to fail at page time and pass only after the oracle's
actions. Those runs are engine-side; the engine does not disclose the agent's name or model, and
they do not appear in "My runs". Their verdicts are recorded in `ADMISSION.md`: all three incidents
passed on 9 December 2026 (world v1.1.0).

## My plays

**Not completed before the deadline, and this file does not pretend otherwise.** Draft scenarios
on the project card open read-only ("Your draft, read-only" — the public half as a solver would
see it); there is no Play control for them there, and the interactive plays were not fitted in
before 20:00 UTC. What I did do, for each incident, is walk the public half end to end in that
preview as its author:

- **warm-session-switch** — from Tsega's 4x-cost complaint: the decision log (switches on warm
  sessions, volume flat), the connection scope audit (one pooled connection holding another
  session's warmth rows), the 12:40 release note, the usage board's uncached share jump; finding
  `route-plugin / session-state-leaks-across-pool` at ~0.85 confidence; fix by rolling the plugin
  back. The tempting wrong moves the preview shows: releasing the policy gate, recreating the
  trace log.
- **mislabelled-easy-ticket** — the ticket whose text says "nothing here is sensitive": intake
  labels from text, the gate holds only sensitive-labelled work, so the payments change runs the
  weak route and CI goes red; finding `policy-gate / gate-bypassed-by-mislabelled-source`; fix by
  rolling intake-bot back.
- **switch-loses-thinking-blocks** — Bekele's re-reading agent and failed CI: the agent log's
  `KeyError: 'thinking_blocks'` on switched sessions, the 11:00 Best-engine note, dead tasks in
  the queue, throughput down while calls per task climb; finding `pi-agent / poison-message`; fix
  by rolling the agent back, then redriving the queue. The tempting destructive move: purging the
  queue.

If the scenarios become interactively playable after the project is submitted, I will play them
through to the debrief and record the scores here in a dated addendum.
