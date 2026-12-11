// The routed extension: every LLM call gets a decision — engine advises,
// policy floors decide, every switch is priced before it happens, every
// decision is one JSONL record. /route explains; /route off pins.
//
// Runs inside the task container via `--extension plugin/src/index.ts`
// (see eval/routed_pi.py). Engine choice: ROUTED_ENGINE=rules|jev.
//
// Shapes verified against Pi 1.6.1's docs/extensions.md:
//   message_end(event.message.usage) · tool_execution_end(event.isError)
//   session_compact · pi.setModel · pi.registerCommand · ctx.model
// Anything marked VERIFY is checked by `npm run typecheck` before a run.

import type { Advice, Engine, Features, Tier } from "./engine.ts";
import { rulesEngine, DEFAULT_RULES, type RulesConfig } from "./engines/rules.ts";
import { jevEngine } from "./engines/jev.ts";
import { makeOpenRouterProbe } from "./engines/jevProbe.ts";
import { draftSpec, renderSpecPrompt } from "./subtask.ts";
import { applyPolicy, DEFAULT_POLICY } from "./floors.ts";
import { priceNextCall, type ProviderPrices, type SwitchEstimate } from "./estimator.ts";
import { activeSignals, type SignalState } from "./signals.ts";
import { writeRecord, type DecisionRecord } from "./traces.ts";

const STRONG_ID = process.env.ROUTED_STRONG_MODEL ?? "harbor-endpoint/glm-5.3";
const CHEAP_ID = process.env.ROUTED_CHEAP_MODEL ?? "routed-cheap/qwen/qwen3-30b-a3b";
// /logs/agent is bind-mounted to the trial dir on the host, so traces survive
// container teardown; /tmp is only a fallback for runs outside Harbor.
const TRACE_PATH =
  process.env.ROUTED_TRACES ?? "/logs/agent/routed-decisions.jsonl";
const DECISIONS_SHOWN = 5;
// Cache TTL in minutes used by the warm-cache floor; providers publish none
// (providers.json cacheLifetimeNote), so it is measured/overridden per run.
const CACHE_TTL_MIN = Number(process.env.ROUTED_CACHE_TTL_MIN ?? "5");
// Experimental (post-submission): defer warm step-downs only when staying is
// priced cheaper — the brief's absolute rule overpays on undiscounted caches.
const PRICE_AWARE = process.env.ROUTED_PRICE_AWARE === "1";
// Per-task cost ceiling in USD (POLICY.md: alerts and stops escalation). 0 = unset.
const COST_CEILING_USD = Number(process.env.ROUTED_COST_CEILING_USD ?? "0");

/** The end-of-task receipt: model mix, spend, cache hit rate, and the
 *  counterfactual cost of running the SAME usage pinned to the strong model —
 *  an ESTIMATE (same tokens at strong list prices), labelled as such. */
export function buildReceipt(
  usage: Record<Tier, { input: number; cached: number; output: number; calls: number }>,
  prices: Record<Tier, ProviderPrices>,
): Record<string, unknown> {
  const cost = (t: Tier) =>
    usage[t].input * prices[t].input + usage[t].cached * prices[t].cachedRead + usage[t].output * prices[t].output;
  const totalIn = usage.strong.input + usage.cheap.input;
  const totalCached = usage.strong.cached + usage.cheap.cached;
  const pinnedStrongEstimate =
    (totalIn - usage.strong.cached - usage.cheap.cached) * prices.strong.input +
    (usage.strong.cached + usage.cheap.cached) * prices.strong.cachedRead +
    (usage.strong.output + usage.cheap.output) * prices.strong.output;
  return {
    modelMix: { strongCalls: usage.strong.calls, cheapCalls: usage.cheap.calls },
    spendUsd: { actual: cost("strong") + cost("cheap"), strong: cost("strong"), cheap: cost("cheap") },
    cacheHitRate: totalIn > 0 ? (usage.strong.cached + usage.cheap.cached) / totalIn : null,
    counterfactualPinnedStrongUsd: { estimate: true, value: pinnedStrongEstimate },
  };
}

// List prices mirror prices/providers.json (source of truth for figures);
// loaded here as the running copy the estimator uses. ROUTED_PRICES_FILE overrides
// with a fresher sheet (see eval/fetch_prices.py) — fail-open to the mirror below.
const PRICES: Record<Tier, ProviderPrices> = (() => {
  // VERIFY against providers.json at build time (npm run typecheck + a loader TODO);
  // values below are the sourced list prices per token, x1M when reading.
  const mirror: Record<Tier, ProviderPrices> = {
    strong: { input: 0.000000697, output: 0.0000014, cachedRead: 0.000000689, cacheWritePremium: 1.0, cacheLifetimeMin: 5 },
    cheap: { input: 0.00000012, output: 0.0000005, cachedRead: 0.00000012, cacheWritePremium: 1.0, cacheLifetimeMin: 5 }, // qwen publishes no cached-read discount via OpenRouter: cached priced as fresh input
  };
  const path = process.env.ROUTED_PRICES_FILE;
  if (!path) return mirror;
  try {
    // deno-lint-ignore no-explicit-any
    const fsMod = (globalThis as any).process ? require("fs") : null;
    if (!fsMod) return mirror;
    const sheet = JSON.parse(fsMod.readFileSync(path, "utf-8"));
    const pick = (id: string): ProviderPrices | null => {
      const e = (sheet.providers || []).find((p: any) => p.modelId === id);
      return e ? { ...mirror[e.side as Tier], ...e.pricesPerToken } : null;
    };
    const strong = pick("glm-5.3") ?? mirror.strong;
    const cheap = pick("qwen/qwen3-30b-a3b") ?? mirror.cheap;
    return { strong, cheap };
  } catch {
    return mirror; // a stale/unreadable sheet must never kill the router
  }
})();

interface RoutedState {
  signals: SignalState;
  calls: number;
  prefixTokens: number;       // estimate: grows with usage + outputs so far
  lastCallAtMs: number;
  compactedAtMs: number;
  sensitiveTouched: boolean;  // a recent tool touched payments/ or auth/
  cleanTurns: number;
  routingOn: boolean;
  lastRecords: DecisionRecord[];
  pendingActual: DecisionRecord | null;
  lastEditPath: string | null;                 // for the same-region edit signal
  usage: Record<Tier, { input: number; cached: number; output: number; calls: number }>; // receipt totals
}

// Tuned thresholds ride the environment (set in the Best/tuning job configs);
// unset -> all zeros -> the engine refuses to advise and the policy holds tier.
function rulesConfigFromEnv(): RulesConfig {
  const num = (name: string): number | undefined => {
    const v = process.env[name];
    if (v === undefined || v === "") return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  return {
    stepUpAfterFailedCommands: num("ROUTED_STEPUP_FAILED") ?? DEFAULT_RULES.stepUpAfterFailedCommands,
    stepUpAfterRepeatEdits: num("ROUTED_STEPUP_EDITS") ?? DEFAULT_RULES.stepUpAfterRepeatEdits,
    cleanTurnsToStepDown: num("ROUTED_STEPDOWN_CLEAN") ?? DEFAULT_RULES.cleanTurnsToStepDown,
  };
}

export default function routed(pi: any): void {
  const rulesCfg = rulesConfigFromEnv();
  // Engine choice: rules (no LLM, the default and the reported engine) or jev
  // (hosted stand-in classifier via OpenRouter, hard-validated answers). A
  // missing key or probe failure falls back to rules — the run never breaks.
  let engine: Engine = rulesEngine(rulesCfg);
  if (process.env.ROUTED_ENGINE === "jev") {
    const key = process.env.OPENROUTER_API_KEY;
    const model = process.env.ROUTED_JEV_MODEL ?? "qwen/qwen3-30b-a3b"; // the pool's cheap model as stand-in classifier
    if (key) {
      engine = jevEngine(makeOpenRouterProbe(model, key));
    } else {
      pi.logs?.warn?.("[routed] ROUTED_ENGINE=jev but no OPENROUTER_API_KEY; using rules");
    }
  }
  const state: RoutedState = {
    signals: { failedCommandsInARow: 0, failingTests: false, sameRegionEdits: 0, turnsWithoutProgress: 0, cleanTurnsAtHighTier: 0 },
    calls: 0, prefixTokens: 0, lastCallAtMs: Date.now(), compactedAtMs: 0,
    sensitiveTouched: false, cleanTurns: 0, routingOn: true, lastRecords: [], pendingActual: null,
    lastEditPath: null,
    usage: { strong: { input: 0, cached: 0, output: 0, calls: 0 }, cheap: { input: 0, cached: 0, output: 0, calls: 0 } },
  };
  const fs = traceWriter(TRACE_PATH);
  const currentTier = (ctx: any): Tier => (ctx?.model?.id?.includes("qwen3-30b") ? "cheap" : "strong");

  // --- signals -----------------------------------------------------------------
  pi.on("tool_execution_end", (event: any) => {
    const args = JSON.stringify(event.args ?? {});
    if (/payments\/|auth\//.test(args)) state.sensitiveTouched = true;
    if (event.isError) {
      state.signals.failedCommandsInARow += 1;
      if (/test|pytest|jest|vitest/i.test(args)) state.signals.failingTests = true;
    } else {
      state.signals.failedCommandsInARow = 0;
      state.signals.failingTests = false;
    }
    // Same-region edit signal (POLICY.md: "the same region edited three times
    // without progress"): consecutive edits to the same file count up; any
    // successful non-edit command (progress) or a different file resets them.
    const path = event.args?.path ?? event.args?.edits?.[0]?.path;
    if (event.toolName === "edit" && typeof path === "string") {
      state.signals.sameRegionEdits = path === state.lastEditPath ? state.signals.sameRegionEdits + 1 : 1;
      state.lastEditPath = path;
    } else if (!event.isError && event.toolName !== "edit") {
      state.signals.sameRegionEdits = 0;
      state.lastEditPath = null;
    }
  });

  pi.on("session_compact", () => {
    // A compaction is the cache reset it is.
    state.compactedAtMs = Date.now();
  });

  // End-of-task receipt (POLICY.md "what the engineer sees"): written when the
  // agent settles — model mix, spend, cache hit rate, and the pinned-strong
  // counterfactual, labelled an estimate. Best-effort, like every trace write.
  pi.on("agent_settled", () => {
    try {
      const receipt = buildReceipt(state.usage, PRICES);
      receipt.taskId = process.env.HARBOR_TASK_ID ?? "unknown";
      receipt.calls = state.calls;
      const fsReceipt = traceWriter(TRACE_PATH.replace("routed-decisions.jsonl", "routed-receipt.json"));
      fsReceipt(receipt as unknown as DecisionRecord);
      pi.logs?.info?.(`[routed] receipt: ${JSON.stringify(receipt)}`);
    } catch { /* a receipt failure must never kill the run */ }
  });

  // --- usage capture + the decision loop ----------------------------------------
  pi.on("message_end", async (event: any, ctx: any) => {
    const msg = event.message;
    if (msg?.role !== "assistant") return;
    const usage = msg.usage ?? {};
    const u = {
      input: usage.inputTokens ?? usage.input ?? 0,
      cachedRead: usage.cachedInputTokens ?? usage.cachedInput ?? 0,
      cacheWrite: usage.cacheWriteTokens ?? usage.cacheWrite ?? 0,
      output: usage.outputTokens ?? usage.output ?? 0,
    };
    state.calls += 1;
    state.prefixTokens = Math.max(state.prefixTokens + u.output, u.input + u.output);
    state.lastCallAtMs = Date.now();

    // Receipt totals: usage accrues to the tier that actually served the call.
    const servedTier = currentTier(ctx);
    state.usage[servedTier].input += u.input;
    state.usage[servedTier].cached += u.cachedRead;
    state.usage[servedTier].output += u.output;
    state.usage[servedTier].calls += 1;

    // Fill the previous decision's record with what the provider actually reported.
    if (state.pendingActual) {
      state.pendingActual.actualUsage = u;
      fs(state.pendingActual);
      state.pendingActual = null;
    }

    // Cost ceiling (POLICY.md): alerts and stops escalation. Zero (default)
    // means unset; spend is priced from the same sheet the estimator uses.
    const spent =
      state.usage.strong.input * PRICES.strong.input + state.usage.strong.cached * PRICES.strong.cachedRead +
      state.usage.strong.output * PRICES.strong.output + state.usage.cheap.input * PRICES.cheap.input +
      state.usage.cheap.cached * PRICES.cheap.cachedRead + state.usage.cheap.output * PRICES.cheap.output;
    if (COST_CEILING_USD > 0 && spent > COST_CEILING_USD && state.routingOn) {
      state.routingOn = false;
      ctx?.ui?.notify?.(`[routed] cost ceiling ${COST_CEILING_USD} USD exceeded (~${spent.toFixed(4)}): routing off, pinned`, "error");
    }

    const signals = { ...state.signals };
    signals.cleanTurnsAtHighTier = activeSignals(signals).length === 0 ? state.cleanTurns + 1 : 0;
    state.cleanTurns = signals.cleanTurnsAtHighTier;

    const tier = currentTier(ctx);
    const features: Features = {
      callsSoFar: state.calls,
      current: tier,
      cleanBreakOK: rulesCfg.cleanTurnsToStepDown > 0 && state.cleanTurns >= rulesCfg.cleanTurnsToStepDown,
      lastEditFailed: signals.failedCommandsInARow > 0,
      editsSoFar: signals.sameRegionEdits,
      activeSignals: activeSignals(signals),
      promptTokens: state.prefixTokens,
    };

    let advice: Advice;
    try {
      advice = await engine.suggest(features);
    } catch (err) {
      // An engine that cannot advise must not break the run: hold the tier, log it.
      advice = { tier, effort: "default", confidence: 0, reason: `engine unavailable: ${(err as Error).message}` };
    }

    // Cold only after a compaction that postdates the last call, or a gap
    // longer than the cache TTL; anything else is warm (defer step-downs).
    const cacheAgeMs = state.compactedAtMs > state.lastCallAtMs
      ? Number.POSITIVE_INFINITY
      : Date.now() - state.lastCallAtMs;
    const cacheIsWarm = cacheAgeMs < CACHE_TTL_MIN * 60_000;

    // Price-aware variant: price the would-be switch BEFORE the policy so the
    // warm-cache deferral can compare stay vs switch instead of always deferring.
    let priced: { stayCost: number; switchCost: number } | undefined;
    if (
      PRICE_AWARE && cacheIsWarm &&
      advice.tier === "cheap" && tier === "strong"
    ) {
      const est = priceNextCall(state.prefixTokens, PRICES[tier], PRICES[advice.tier], cacheAgeMs / 60_000);
      priced = { stayCost: est.stayCost, switchCost: est.switchCost };
    }

    const decision = state.routingOn
      ? applyPolicy({ ...DEFAULT_POLICY, priceAwareStepDown: PRICE_AWARE }, advice, {
          currentTier: tier,
          touchesSensitivePath: state.sensitiveTouched,
          cacheIsWarm,
          priced,
        })
      : { tier, effort: advice.effort, rule: "routing off (pinned)" };

    const estimate: SwitchEstimate | null = decision.tier !== tier
      ? priceNextCall(state.prefixTokens, PRICES[tier], PRICES[decision.tier], cacheAgeMs / 60_000)
      : null;

    if (decision.tier !== tier) {
      // pi.setModel takes a model OBJECT from ctx.modelRegistry (docs/extensions.md),
      // is awaited, and returns false when auth is missing — it does not throw.
      // verify-best1 caught the silent no-op of passing the qualified id string.
      const target = decision.tier === "strong" ? STRONG_ID : CHEAP_ID;
      // POLICY.md "allowed models": only the two pool ids may ever serve a call —
      // a configured target that is not the policy's model for that tier is refused.
      const allowed = DEFAULT_POLICY.allowedModels[decision.tier];
      if (!target.endsWith(allowed)) {
        decision.rule += ` (refused: ${target} is not the policy's allowed ${decision.tier} model ${allowed})`;
      } else {
        try {
          const [provider, ...rest] = target.split("/");
          const modelObj = ctx?.modelRegistry?.find?.(provider, rest.join("/"));
          if (!modelObj) {
            decision.rule += ` (target ${target} not in model registry)`;
          } else {
            const ok = await pi.setModel(modelObj);
            if (!ok) decision.rule += ` (setModel returned false: no auth for ${target})`;
          }
        } catch (err) {
          decision.rule += ` (setModel failed: ${(err as Error).message})`;
        }
      }
    }

    const record: DecisionRecord = {
      ts: new Date().toISOString(),
      taskId: process.env.HARBOR_TASK_ID ?? "unknown",
      callIndex: state.calls,
      engine: engine.name,
      features,
      adviceTier: advice.tier, adviceEffort: advice.effort, adviceConfidence: advice.confidence,
      decision, estimate, actualUsage: null,
    };
    state.pendingActual = record;
    state.lastRecords.push(record);
    if (state.lastRecords.length > 20) state.lastRecords.shift();
  });

  // --- /route and /route off ------------------------------------------------------
  // --- level-2 routing: the delegate tool -----------------------------------
  // A sub-task handed to a FRESH context on the cheap side, built from a
  // written spec (subtask.ts) — the parent's history is never sent. Capped by
  // ROUTED_SUBTASK_MAX (default 8) so a delegation-happy session cannot run
  // away; every call's usage lands in the receipt totals and a trace record.
  const SUBTASK_MAX = Number(process.env.ROUTED_SUBTASK_MAX ?? "8");
  let subtasksRun = 0;
  try {
    pi.registerTool?.({
      name: "delegate",
      label: "Delegate sub-task",
      description:
        "Hand a self-contained sub-task (lookup, summary, verification) to a cheaper model " +
        "running from a written spec. The sub-task must not need this conversation's history.",
      promptGuidelines: [
        "Use delegate for self-contained lookups, summaries, or checks whose inputs you can state fully.",
        "Do not use delegate for work that depends on context you have not written down.",
      ],
      parameters: {
        type: "object",
        properties: {
          goal: { type: "string", description: "One sentence: what the sub-task must produce" },
          knowns: { type: "array", items: { type: "string" }, description: "Facts the sub-task should not rediscover" },
          acceptance: { type: "string", description: "How to recognize a correct result" },
        },
        required: ["goal", "acceptance"],
        additionalProperties: false,
      },
      async execute(_toolCallId: any, params: any) {
        if (subtasksRun >= SUBTASK_MAX) {
          return { content: [{ type: "text", text: `delegate cap reached (${SUBTASK_MAX}); do this yourself.` }] };
        }
        const key = process.env.OPENROUTER_API_KEY;
        if (!key) {
          return { content: [{ type: "text", text: "delegate unavailable (no cheap-side key)." }] };
        }
        const spec = draftSpec(String(params.goal), (params.knowns ?? []).map(String), String(params.acceptance));
        const prompt = renderSpecPrompt(spec); // the child's ENTIRE context
        subtasksRun += 1;
        try {
          const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: CHEAP_ID.split("/").slice(1).join("/"),
              max_tokens: 2000,
              store: false,
              messages: [{ role: "user", content: prompt }],
            }),
          });
          if (!res.ok) return { content: [{ type: "text", text: `delegate failed: HTTP ${res.status}` }] };
          const body: any = await res.json();
          const text: string = body?.choices?.[0]?.message?.content ?? "";
          const u = body?.usage ?? {};
          // Receipt totals + a trace record: the sub-task is a real model call.
          state.usage.cheap.input += u.prompt_tokens ?? 0;
          state.usage.cheap.output += u.completion_tokens ?? 0;
          state.usage.cheap.calls += 1;
          fs({
            ts: new Date().toISOString(),
            taskId: process.env.HARBOR_TASK_ID ?? "unknown",
            callIndex: -subtasksRun, // negative: sub-task, not a main-loop call
            engine: "subtask",
            features: { callsSoFar: state.calls, current: "strong", cleanBreakOK: false, lastEditFailed: false, editsSoFar: 0, activeSignals: [], promptTokens: u.prompt_tokens ?? 0 },
            adviceTier: "cheap", adviceEffort: "low", adviceConfidence: 1,
            decision: { tier: "cheap", effort: "low", rule: `subtask delegated (fresh spec context, ${prompt.length} chars)` },
            estimate: null,
            actualUsage: { input: u.prompt_tokens ?? 0, cachedRead: 0, cacheWrite: 0, output: u.completion_tokens ?? 0 },
          });
          return { content: [{ type: "text", text: text || "(empty result)" }] };
        } catch (err) {
          return { content: [{ type: "text", text: `delegate failed: ${(err as Error).message}` }] };
        }
      },
    });
  } catch { /* registerTool unavailable in this Pi build: level-2 stays spec-only */ }

  pi.registerCommand("route", {
    description: "Explain the latest routing decisions; `/route off` pins one model.",
    handler: async (args: any, ctx: any) => {
      const input = String(args?.input ?? args ?? "").trim();
      if (input === "off") {
        state.routingOn = false;
        ctx.ui.notify(`routing OFF — pinned to ${currentTier(ctx)} (${ctx.model?.id})`, "info");
        return;
      }
      if (input === "on") {
        state.routingOn = true;
        ctx.ui.notify("routing ON", "info");
        return;
      }
      const lines = state.lastRecords.slice(-DECISIONS_SHOWN).map(
        (r) => `#${r.callIndex} ${r.adviceTier}->${r.decision.tier} (${r.decision.rule}) est:${r.estimate ? Math.round(r.estimate.switchCost) : "-"} conf:${r.adviceConfidence}`,
      );
      ctx.ui.notify(lines.length ? lines.join("\n") : "no decisions yet", "info");
    },
  });
}

function traceWriter(path: string): (r: DecisionRecord) => void {
  // Best-effort JSONL append; a trace failure must never kill the run.
  let append: (line: string) => void = () => {};
  try {
    // Node fs via dynamic import so the module also loads under Pi's bundler.
    // deno-lint-ignore no-explicit-any
    const fsMod = (globalThis as any).process
      ? // eslint-disable-next-line @typescript-eslint/no-var-requires
        require("fs")
      : null;
    if (fsMod) {
      fsMod.mkdirSync(path.split("/").slice(0, -1).join("/"), { recursive: true });
      append = (line) => fsMod.appendFileSync(path, line + "\n");
    }
  } catch {
    /* traces unavailable in this runtime; decisions still shown via /route */
  }
  return (r) => { try { append(JSON.stringify(r)); } catch { /* never kill the run */ } };
}

export function main(): void {
  console.log(`[routed] engine=${process.env.ROUTED_ENGINE ?? "rules"} strong=${STRONG_ID} cheap=${CHEAP_ID}`);
}
