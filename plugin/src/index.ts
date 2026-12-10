// The extension entry point. Registered as the Pi extension via
// `--extension plugin/src/index.ts` (see eval/routed_pi.py).
//
// Flow per LLM call:
//   signals.ts collects -> engine (rules | jev) advises -> estimator prices any
//   switch -> floors.ts applies the policy -> decision is executed and written
//   to traces/ as one JSONL record. `/route` explains recent decisions in
//   plain words; `/route off` pins a single model (routing returns the pinned tier).

// TODO (index): wire the hooks to the pinned Pi version's Extension API
// (pi.setModel, model_select, before_provider_request) and record how a model
// change takes effect (DESIGN.md must state it and how it was tested).
export const ROUTED_ENGINE = process.env.ROUTED_ENGINE ?? "rules";

export function main(): void {
  console.log(`[routed] engine=${ROUTED_ENGINE} (skeleton; hooks land with the pinned Pi version)`);
}

if (import.meta.main) main();
