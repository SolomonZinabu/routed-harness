# ADMISSION — Week 1 Interim: A World Where Routing Fails

Admission results for the three scenarios of `software/copperline-solomon` (world v1.1.0),
as reported by the Sim Hours project card's Check (assignment `affffb83-53dd-4ce0-b6fb-3ee1252be91c`).
Every verdict below is copied from a real Check run on 9 December 2026; nothing is back-filled.

## Verdicts

| Scenario | Admission | Checked at (EAT) |
|---|---|---|
| warm-session-switch | ADMITTED (world 1.1.0; final passing version added the plugin connection scope audit as diagnostic evidence) | 9 Dec 2026, ~20:00 |
| mislabelled-easy-ticket | ADMITTED (first admitted 8 Dec on world 1.0.0; re-admitted unchanged on world 1.1.0) | 9 Dec 2026, ~20:00 |
| switch-loses-thinking-blocks | ADMITTED (world 1.1.0; final version is the poison-message rework) | 9 Dec 2026, ~21:00 |

## How each scenario got there

### warm-session-switch — The warm session that paid full price
- Fault: `session-state-leaks-across-pool` on `route-plugin` (share_bp 10000), injected after
  the 12:40 rollout beat; fix check `tenant_isolated` on `route-plugin`; oracle: roll the plugin back.
- Failed twice with `symptom_not_observed`: the check passed while the fault was active, because the
  world had **no pooled connections for the leak to cross** — the engine's own reference world runs
  services through a pooler, ours did not.
- Fix: world v1.1.0 adds `plugin-pool` (transaction pooling) behind the plugin, and the scenario
  opens with `pooler.configure` + `service.traffic` beats so real session traffic is pooled before
  the rollout. Re-checked on world 1.1.0.

### mislabelled-easy-ticket — The easy ticket that was not
- Fault: `gate-bypassed-by-mislabelled-source` on `policy-gate` (share_bp 10000, where
  source: sensitive, writer intake-bot); fix check `gate_holds`; oracle: roll intake-bot back.
- **Admitted on the first Check** (8 Dec, on world 1.0.0) — this fault mislabels message attributes
  from injection, so the gate observably fails at page time.
- Re-checked on 9 Dec only because saving world v1.1.0 requires every scenario to be saved and
  checked against the newest world version; its content is unchanged.

### switch-loses-thinking-blocks — The session that forgot itself
- Final fault: `poison-message` on `pi-agent` (every 4th task fails with
  `KeyError: 'thinking_blocks'` — the session-start reader cannot decode the switched model's
  turns), injected after the 11:00 engine beat; fix check `store_no_dead` on `task-queue`;
  oracle: roll the agent back, then redrive the queue. Diagnostic evidence: the agent log, its
  health view, and its throughput — all differ from a fault-free world while the fault is active.
- Failed three times on the way here. First twice with `symptom_not_observed` under
  `renamed-field-read-as-default` + `fields_read_correctly`: the reader-pin had no rename to
  misread (the 11:00 beat was a `noop`), and adding a real `worker.schema` rename beat did not
  activate it either. The rework keeps the documented behaviour the scenario rests on (Pi drops
  another model's thinking blocks after a switch — the brief's Context integrity requirement) and
  models its consequence the engine can actually simulate: the stored turn fails to decode, the
  task errors and retries out, dead tasks sit in the queue.
- This is the same pattern as the engine's own teaching example (poison-message on a consumer,
  `store_no_dead`, rollback + redrive oracle).

## Process notes (what admission taught us)

- Admission replays the sealed oracle trajectory five times and requires the fix checks to **fail at
  page time** and pass only after the oracle's action. A scenario whose fault has no visible effect
  fails with `symptom_not_observed` regardless of which check kind is chosen.
- Two of our three faults needed a *trigger* in the scenario to bite: a schema rename must be
  released (`worker.schema` beat), pooled state must exist (`service.traffic` through a pooler).
  The third (gate mislabelling) is active from injection, which is why it admitted first.
- The card's Check queue on deadline day ran ~10–35 minutes per scenario; HTTP 504s on the Check
  button are gateway timeouts — admission continues server-side and the result still lands.

## Repository state at submission

- World: `interim/world/world.yaml` — `software/copperline-solomon` v1.1.0 (16 components).
- Scenarios: `interim/world/scenarios/<id>/{scenario,sealed,rubric}.yaml`, all pinned to world 1.1.0.
- The sealed halves are in this repository because the interim brief requires the scenario files as
  loaded; they are never discussed in public channels.
