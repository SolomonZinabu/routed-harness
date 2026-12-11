// The deterministic engine: no LLM anywhere. Rules on session features only.
// The brief requires at least one engine that uses no LLM — this is it.

import type { Advice, Engine, Features } from "../engine.ts";

export interface RulesConfig {
  // Step up (cheap -> strong) when any of these fire:
  stepUpAfterFailedCommands: number; // failed commands/tests in a row
  stepUpAfterRepeatEdits: number;    // same region edited N times without progress
  // Step down (strong -> cheap) when:
  cleanTurnsToStepDown: number;      // consecutive clean turns at high tier
}

export const DEFAULT_RULES: RulesConfig = {
  // TODO (tuning): set from tuning runs, not by guesswork. Values land after
  // the first tuning tasks; until then the engine refuses to fire (see below).
  stepUpAfterFailedCommands: 0,
  stepUpAfterRepeatEdits: 0,
  cleanTurnsToStepDown: 0,
};

export function rulesEngine(cfg: RulesConfig = DEFAULT_RULES): Engine {
  return {
    name: "rules",
    async suggest(f: Features): Promise<Advice> {
      if (cfg.stepUpAfterFailedCommands === 0) {
        throw new Error("rules engine not tuned yet: thresholds unset (see DEFAULT_RULES TODO)");
      }
      const stepping = f.activeSignals.length > 0 || f.lastEditFailed;
      if (stepping && f.current === "cheap") {
        return {
          tier: "strong", effort: "default",
          confidence: 0.6,
          reason: `step-up signals firing: ${f.activeSignals.join(", ") || "last edit failed"}`,
        };
      }
      if (!stepping && f.current === "strong" && f.cleanBreakOK) {
        return {
          tier: "cheap", effort: "default", confidence: 0.55,
          reason: `no step-up signals for ${cfg.cleanTurnsToStepDown} clean turns`,
        };
      }
      return { tier: f.current, effort: "default", confidence: 0.7, reason: "hold current tier" };
    },
  };
}
