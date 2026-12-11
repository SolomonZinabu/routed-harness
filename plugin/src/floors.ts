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
  // Experimental (post-submission): when true, a warm-cache step-down deferral only
  // holds when STAYING is priced cheaper than switching (ctx.priced). Our records
  // show the brief's absolute rule overpays ~5.8x/call on pools whose strong side
  // barely discounts cached reads (glm-5.3: 0.689 vs 0.697 input).
  priceAwareStepDown?: boolean;
}

export const DEFAULT_POLICY: Policy = {
  // Final values live in policy/policy.json (validated against policy.schema.json)
  // and are kept in sync with this default; the version tags the pair.
  version: "0.1.0-draft",
  allowedModels: { strong: "glm-5.3", cheap: "qwen/qwen3-30b-a3b" },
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
  // Priced comparison for the would-be switch (from the estimator), when available.
  priced?: { stayCost: number; switchCost: number };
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
  const wantsSwitch = advice.tier !== ctx.currentTier;
  const steppingDown = wantsSwitch && ctx.currentTier === "strong" && advice.tier === "cheap";
  if (wantsSwitch && ctx.cacheIsWarm && steppingDown) {
    // Brief-faithful default: a warm cache always defers the step-down.
    // Price-aware variant (experimental): defer only when staying is actually cheaper.
    if (p.priceAwareStepDown && ctx.priced && ctx.priced.switchCost < ctx.priced.stayCost) {
      return {
        tier: advice.tier, effort: advice.effort,
        rule: `price-aware: switch wins warm (stay ${ctx.priced.stayCost.toFixed(6)} > switch ${ctx.priced.switchCost.toFixed(6)})`,
      };
    }
    return { tier: ctx.currentTier, effort: advice.effort, rule: "no-switch: cache is warm, step-down deferred" };
  }
  return { tier: advice.tier, effort: advice.effort, rule: "engine advice accepted" };
}
