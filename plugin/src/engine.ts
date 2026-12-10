// The shared engine interface: every decision engine implements this.
// An engine only ADVISES; the policy (floors.ts) decides after it.

export type Tier = "strong" | "cheap"; // A-side model vs B-side model
export type Effort = "low" | "default" | "high";

/** Session signals the engines may read (collected by signals.ts). */
export interface Features {
  callsSoFar: number;       // LLM calls in this session so far
  current: Tier;            // which side is serving now
  cleanBreakOK: boolean;    // is a clean switch point available (subtask start / after compaction)?
  lastEditFailed: boolean;  // did the last edit/command fail?
  editsSoFar: number;       // edits made in this session
  activeSignals: string[];  // step-up signals currently firing (failed command, failing tests, repeat edits...)
  promptTokens: number;     // current prefix size, our estimate
}

/** What an engine returns for the next call. */
export interface Advice {
  tier: Tier;
  effort: Effort;
  confidence: number; // 0..1 — logged and checked against outcomes
  reason: string;     // one plain sentence, goes in the decision record
}

export interface Engine {
  name: string;
  suggest(features: Features): Promise<Advice>;
}
