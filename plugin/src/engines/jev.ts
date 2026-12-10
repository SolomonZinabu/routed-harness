// The classifier engine: one hosted decision model (Jev, or a stand-in),
// asked ONE multiple-choice question built from session features.
// The answer is validated hard — a hallucinated answer throws, never routes.

import type { Advice, Engine, Features } from "../engine.ts";

// TODO (config): the actual model id, from the model pool decision.
export const JEV_MODEL = "typesafe/jev-latest";

export interface Probe {
  (req: unknown): Promise<{ stopReason: string; answers: Record<string, unknown> }>;
}

export function jevEngine(probe: Probe): Engine {
  return {
    name: "jev",
    async suggest(f: Features): Promise<Advice> {
      if (!probe) throw new Error("classifier is unavailable");
      const result = await probe({
        states: {
          callsSoFar: f.callsSoFar,
          current: f.current,
          cleanBreakOK: f.cleanBreakOK,
          lastEditFailed: f.lastEditFailed,
          editsSoFar: f.editsSoFar,
          activeSignals: f.activeSignals,
          promptTokens: f.promptTokens,
        },
        questions: {
          tier: {
            type: "choice",
            instructions:
              "Choose the capability needed for the next software engineering step:",
            A: "Complex diagnosis or sustained difficulty that warrants the higher-capability model",
            B: "Routine retrieval, a straightforward edit, or verification with recent context",
          },
        },
      });
      const answer = result.answers.tier as
        | { type: string; choice: string; confidence: number }
        | undefined;
      if (
        result.stopReason !== "stop" || answer?.type !== "choice" ||
        (answer.choice !== "A" && answer.choice !== "B") ||
        !Number.isFinite(answer.confidence) || answer.confidence < 0 || answer.confidence > 1
      ) {
        throw new Error("classifier did not return valid tier advice");
      }
      return {
        tier: answer.choice === "A" ? "strong" : "cheap",
        effort: answer.choice === "B" ? "low" : "high",
        confidence: answer.confidence,
        reason: `classifier recommended tier ${answer.choice} from session signals`,
      };
    },
  };
}
