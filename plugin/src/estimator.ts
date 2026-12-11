// Every switch is priced BEFORE it happens, from prefix size, cache warmth
// and the provider's published prices. After the call, the provider-reported
// cached/uncached counts are logged so the estimate can be checked.

export interface ProviderPrices {
  // All per million tokens, in USD, at LIST price (prices/providers.json is the source of truth).
  input: number;
  output: number; // used by the receipt/ceiling spend accounting; the switch-vs-stay anchor itself is prefix-only
  cachedRead: number;
  cacheWritePremium: number; // multiplier on base input for a cache write
  cacheLifetimeMin: number;  // idle minutes before the cache expires
}

export interface SwitchEstimate {
  stayCost: number;   // token-equivalent or USD cost of the next call staying
  switchCost: number; // cost of the next call switching (full re-write of the prefix)
  paysImmediately: boolean;
  reason: string;
}

/** The brief's worked example, as code: stay = prefix * cachedRead; switch = prefix * writePremium / priceRatio. */
export function priceNextCall(prefixTokens: number, current: ProviderPrices, target: ProviderPrices, cacheAgeMin: number): SwitchEstimate {
  const cacheWarm = cacheAgeMin <= current.cacheLifetimeMin;
  const stay = cacheWarm ? prefixTokens * current.cachedRead : prefixTokens * current.input;
  const switchCost = prefixTokens * target.input * target.cacheWritePremium;
  return {
    stayCost: stay,
    switchCost: switchCost,
    paysImmediately: switchCost < stay,
    reason: cacheWarm
      ? `cache warm (${cacheAgeMin}m <= ${current.cacheLifetimeMin}m): staying reads at cached price`
      : `cache cold (${cacheAgeMin}m > ${current.cacheLifetimeMin}m): a switch pays sooner`,
  };
}

// TODO (estimator): extend with effort-change pricing (does an effort change keep the cache?
// check from provider docs and our own logs — record the answer in DESIGN.md).
