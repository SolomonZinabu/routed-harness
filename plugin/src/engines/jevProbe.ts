// The live probe behind the Jev engine: asks a hosted stand-in classifier ONE
// strict-JSON question built from the session features, and maps the reply
// into the Probe shape jevEngine validates. Any malformed answer throws —
// jevEngine's hard validation (and the caller's hold-tier fallback) does the rest.

import type { Probe } from "./jev.ts";

const TIMEOUT_MS = 20_000;

export function makeOpenRouterProbe(model: string, apiKey: string): Probe {
  return async (req: unknown) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2000,
          store: false,
          messages: [
            {
              role: "system",
              content:
                "You are a routing classifier. Answer with ONE JSON object and nothing else: " +
                '{"choice":"A"|"B","confidence":<0..1>}. A = the next step needs the higher-capability ' +
                "model (complex diagnosis, sustained difficulty). B = routine retrieval, a straightforward " +
                "edit, or verification with recent context.",
            },
            { role: "user", content: JSON.stringify(req) },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`probe HTTP ${res.status}`);
      }
      const body: any = await res.json();
      const text: string = body?.choices?.[0]?.message?.content ?? "";
      const parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim());
      if (parsed.choice !== "A" && parsed.choice !== "B") {
        throw new Error("probe answer is not a choice of A or B");
      }
      return {
        stopReason: body?.choices?.[0]?.finish_reason === "stop" ? "stop" : String(body?.choices?.[0]?.finish_reason ?? "unknown"),
        answers: {
          tier: {
            type: "choice",
            choice: parsed.choice,
            confidence: Number(parsed.confidence),
          },
        },
      };
    } finally {
      clearTimeout(timer);
    }
  };
}
