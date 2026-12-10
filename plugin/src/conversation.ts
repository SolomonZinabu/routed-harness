// Conversation tracking: prefix size and cache warmth per provider.
// A compaction is the cache reset it is — treat it as cold, always.

export interface ConversationState {
  prefixTokens: number;
  lastCallAtMin: number;      // minutes since the last call to THIS provider
  compactedAt: number[];      // virtual minutes when compactions happened
}

export function cacheAgeMin(s: ConversationState, nowMin: number): number {
  const compacted = s.compactedAt.filter((t) => t > s.lastCallAtMin && t <= nowMin).length;
  if (compacted > 0) return Number.POSITIVE_INFINITY; // compaction = cache reset
  return nowMin - s.lastCallAtMin;
}

// TODO (conversation): wire to Pi's conversation events for the real prefix
// size; until then promptTokens stays an estimate (and the estimator's error
// is logged and reported, as the reference build does).
