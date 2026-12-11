// Config loading: policy file + price sheets. Fail loudly if anything is
// still a TODO — a silent placeholder routing real traffic is worse than a crash.

import { DEFAULT_POLICY, type Policy } from "./floors.ts";
import type { ProviderPrices } from "./estimator.ts";

export interface Pool {
  strong: { modelId: string; prices: ProviderPrices };
  cheap: { modelId: string; prices: ProviderPrices };
}

// TODO (config): load policy/policy.json and prices/providers.json, validate
// against policy/policy.schema.json, and verify the >=3x per-token ratio rule.
export function loadConfig(): { policy: Policy; pool: Pool } {
  const policy = DEFAULT_POLICY;
  const pool = {
    strong: { modelId: "TODO-strong", prices: { input: 0, output: 0, cachedRead: 0, cacheWritePremium: 0, cacheLifetimeMin: 0 } },
    cheap: { modelId: "TODO-cheap", prices: { input: 0, output: 0, cachedRead: 0, cacheWritePremium: 0, cacheLifetimeMin: 0 } },
  };
  for (const side of ["strong", "cheap"] as const) {
    if (pool[side].modelId.startsWith("TODO")) {
      throw new Error(`model pool not decided yet (${side}); fill prices/providers.json after the pool probe`);
    }
  }
  return { policy, pool };
}
