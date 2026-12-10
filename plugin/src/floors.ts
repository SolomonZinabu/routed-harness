// The policy: rules a non-engineer can read, applied AFTER any engine's advice.
// The engine suggests; this decides. Nothing in task text can push below a floor.

import type { Tier } from "./engine.ts";

export type { Tier };

export interface Policy {
  version: string;
  allowedModels: { strong: string; cheap: string };     // model ids from prices/providers.json
  costCeilingPerTaskMinor: number;                      // stop-and-alert ceiling per task
  latencyTargetP50Ms: number;                           // advisory target
  sensitiveFloors: { pathPrefixes: string[]; minimumTier: "strong" };  // payments/, auth/ ...
  stepUp: string;                                       // plain-language rule (mirrors rules.ts config)
  stepDown: string;
  noSwitch: string;                                     // when switching is forbidden (warm cache)
}

export const DEFAULT_POLICY: Policy = {
  // Final values live in policy/policy.json (validated against policy.schema.json)
  // and are kept in sync with this default; the version tags the pair.
  version: "0.1.0-draft",
  allowedModels: { strong: "z-ai/glm-5.3", cheap: "google/gemini-2.5-flash-lite" },
  costCeilingPerTaskMinor: 0,
  latencyTargetP50Ms: 0,
  sensitiveFloors: { pathPrefixes: ["payments/", "auth/"], minimumTier: "strong" },
  stepUp: "failed command, failing tests, or the same region edited three times without progress",
  stepDown: "two clean turns at the higher tier",
  noSwitch: "never switch mid-session while the cache is warm unless a floor forces the strong tier",
};

export interface Decision {
  tier: Tier;
  effort: "low" | "default" | "high";
  rule: string; // the policy rule that fired — logged in every decision record
}

export interface PolicyContext {
  currentTier: Tier;
  touchesSensitivePath: boolean;
  cacheIsWarm: boolean;
}

/** Apply floors and the no-switch rule to an engine's advice. Pure: same inputs, same decision. */
export function applyPolicy(
  p: Policy,
  advice: { tier: Tier; effort: "low" | "default" | "high" },
  ctx: PolicyContext,
): Decision {
  // Floor: sensitive work never runs below the strong tier, whatever the engine suggests.
  if (ctx.touchesSensitivePath && advice.tier !== p.sensitiveFloors.minimumTier) {
    return { tier: p.sensitiveFloors.minimumTier, effort: advice.effort, rule: "floor: sensitive path requires the strong tier" };
  }
  // A step DOWN never pays immediately while the cache is warm (see estimator): refuse it.
  const wantsSwitch = advice.tier !== ctx.currentTier;
  const steppingDown = wantsSwitch && ctx.currentTier === "strong" && advice.tier === "cheap";
  if (wantsSwitch && ctx.cacheIsWarm && steppingDown) {
    return { tier: ctx.currentTier, effort: advice.effort, rule: "no-switch: cache is warm, step-down deferred" };
  }
  return { tier: advice.tier, effort: advice.effort, rule: "engine advice accepted" };
}
