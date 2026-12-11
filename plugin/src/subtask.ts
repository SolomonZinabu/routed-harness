// Level-2 routing: sub-tasks handed to a fresh context with a WRITTEN SPEC
// instead of the full history. The spec is the one place where assembling
// context is our job: what the child needs so it does not rediscover what
// the parent knew. State here what context it receives and what it costs.

export interface SubtaskSpec {
  goal: string;          // one sentence
  constraints: string[]; // what must not change
  knowns: string[];      // facts the child should not rediscover
  acceptance: string;    // how the result is checked
}

// TODO (subtask): hook this to Pi's sub-agent extension example; the child
// starts cold, so the switch estimator prices it at full input (no cache to lose).
export function draftSpec(goal: string, knowns: string[], acceptance: string): SubtaskSpec {
  return { goal, constraints: ["do not modify files outside the stated scope"], knowns, acceptance };
}

/** The child's ENTIRE context: the spec, rendered. Nothing else is sent —
 *  a fresh context by construction, priced cold by the switch estimator. */
export function renderSpecPrompt(spec: SubtaskSpec): string {
  return [
    `Goal: ${spec.goal}`,
    spec.constraints.length ? `Constraints:\n${spec.constraints.map((c) => `- ${c}`).join("\n")}` : "",
    spec.knowns.length ? `Known facts (do not rediscover these):\n${spec.knowns.map((k) => `- ${k}`).join("\n")}` : "",
    `Acceptance: ${spec.acceptance}`,
    "Return only the result the acceptance criterion describes.",
  ].filter(Boolean).join("\n\n");
}
