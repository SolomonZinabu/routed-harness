// The policy: rules a non-engineer can read, applied AFTER any engine's advice.
// The engine suggests; this decides. Nothing in task text can push below a floor.

export interface Policy {
  version: string;
  allowedModels: { strong: string; cheap: string };     // model ids from prices/providers.json
  costCeilingPerTaskMinor: number;                      // stop-and-alert ceiling per task
  latencyTargetP50Ms: number;                           // advisory target
  sensitiveFloors: { pathPrefixes: string[]; minimumTier: "strong" };  // payments/, auth/ ...
  stepUp: string;                                       // plain-language rule (mirrors rules.ts config)
  stepDown: string;
  noSwitch: string;                                     // when switching is forbidden (warm cache, short session)
}

export const DEFAULT_POLICY: Policy = {
  // TODO (policy): final values come from POLICY.md, kept in sync and versioned.
  version: "0.1.0-draft",
  allowedModels: { strong: "TODO-strong-model-id", cheap: "TODO-cheap-model-id" },
  costCeilingPerTaskMinor: 0,
  latencyTargetP50Ms: 0,
  sensitiveFloors: { pathPrefixes: ["payments/", "auth/"], minimumTier: "strong" },
  stepUp: "failed command, failing tests, or the same region edited three times without progress",
  stepDown: "two clean turns at the higher tier",
  noSwitch: "never switch mid-session while the cache is warm unless a floor forces the strong tier",
};

export interface Decision {
  tier: "strong" | "cheap";
  effort: "low" | "default" | "high";
  rule: string; // the policy rule that fired — logged in every decision record
}

/** Apply floors and no-switch rules to an engine's advice. */
export function applyPolicy(p: Policy, advice: { tier: "strong" | "cheap"; effort: "low" | "default" | "high" }, ctx: {
  touchesSensitivePath: boolean;
  cacheIsWarm: boolean;
  sessionCalls: number;
}): Decision {
  if (ctx.touchesSensitivePath && advice.tier !== "strong") {
    return { tier: "strong", effort: advice.effort, rule: "floor: sensitive path requires the strong tier" };
  }
  if (advice.tier !== ctxCurrentTierDummy(ctx) && ctx.cacheIsWarm && ctx.sessionCalls > 0) {
    // The switch estimator (estimator.ts) must price this before it happens;
    // a warm-cache switch is refused by default (see noSwitch).
    return { tier: strongIfCurrent(ctx), effort: advice.effort, rule: "no-switch: cache is warm" };
  }
  return { tier: advice.tier, effort: advice.effort, rule: "engine advice accepted" };
}

// TODO (floors): replace the two helpers below with real session state once
// conversation.ts lands. They exist so the module compiles and the shape is clear.
function ctxCurrentTierDummy(_ctx: unknown): "strong" | "cheap" { return "strong"; }
function strongIfCurrent(_ctx: unknown): "strong" | "cheap" { return "strong"; }
