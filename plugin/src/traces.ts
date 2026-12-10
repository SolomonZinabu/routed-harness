// One JSONL record per decision — the evidence trail the whole grading reads:
// engine inputs and output, the policy rule that fired, stay/switch estimates,
// and (after the call) the provider-reported actual usage.

import type { Features } from "./engine.ts";
import type { Decision } from "./floors.ts";
import type { SwitchEstimate } from "./estimator.ts";

export interface DecisionRecord {
  ts: string;                 // ISO timestamp
  taskId: string;
  callIndex: number;
  engine: string;
  features: Features;
  adviceTier: string; adviceEffort: string; adviceConfidence: number;
  decision: Decision;
  estimate: SwitchEstimate | null;
  actualUsage: { input: number; cachedRead: number; cacheWrite: number; output: number } | null; // filled after the call
}

export function writeRecord(w: (line: string) => void, r: DecisionRecord): void {
  w(JSON.stringify(r));
}
