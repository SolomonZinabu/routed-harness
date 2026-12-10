// Conversation state: prefix and cache age, with the rule the brief insists on —
// a compaction is the cache reset it is.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheAgeMin, type ConversationState } from "../src/conversation.ts";

const fresh: ConversationState = { prefixTokens: 1_000, lastCallAtMin: 10, compactedAt: [] };

test("cache age is time since the last call to this provider", () => {
  assert.equal(cacheAgeMin(fresh, 12), 2);
});

test("a compaction after the last call makes the cache infinitely old (reset)", () => {
  const compacted: ConversationState = { ...fresh, compactedAt: [11] };
  assert.equal(cacheAgeMin(compacted, 12), Number.POSITIVE_INFINITY);
});

test("an older compaction (before the last call) does not reset anything", () => {
  const older: ConversationState = { ...fresh, compactedAt: [5] };
  assert.equal(cacheAgeMin(older, 12), 2);
});
