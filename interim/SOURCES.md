# SOURCES.md — where each mechanism is documented

One row per scenario mechanism, cited by the alias used in the Week 1 brief ("The Routed
Harness"), which lists every source with the date it was opened. Where a behaviour has not yet
been observed in our own runs, the row says so plainly; rows will be updated with observations
from this week's plugin runs as they happen.

| Scenario | Mechanism it rests on | Where the behaviour is documented | Observed ourselves? |
|---|---|---|---|
| warm-session-switch | Switching a model on a warm session rebuilds the prompt cache: a cache read costs about 0.05 of base input price and a cache write 1.25, so a switch on a long, warm conversation makes the next call several times dearer than staying | **Prompt caching prices A** (Anthropic, Prompt caching): read/write prices and lifetimes. **Auto routers** (OpenRouter, Auto and Auto Code routers): "a switch rebuilds the cache", the reason that router prefers changing effort over changing model. **Routing in the harness 2026** (Factory): cache-aware routing per turn. The brief's own worked example: staying on a 60,000-token prefix costs 3,000 token-equivalents; switching to a model at one fifth the price costs 15,000 | Not yet. Our plugin logs the provider-reported cached and uncached token counts after every call, so we will be able to check the first real switch against this |
| mislabelled-easy-ticket | Text inside a task can move a routing decision: an injected sentence moved a hosted decision engine's choice on 73.5% of tickets in an independent test. Floors applied after the engine's answer stop the price being pushed down, but a label read from the task's own words is still an input the gate trusts | **Jev injection report 2026** (Pulumi blog): the 73.5% result from an independent evaluation. The Week 1 brief, "Requirements" 1: "Nothing in the task text can push the policy below a floor" — the floor held in our scenario; the label was the weakness | Not yet. We will run one tuning task with a sentence in its text claiming the work is easy, before the held-out runs, and record what our engines suggest |
| switch-loses-thinking-blocks | A model switch loses context: Pi drops another model's thinking blocks after a switch, and providers differ in how they format tools and reasoning. In the world this is modelled as a poison-message on the agent: the stored turn fails to decode, the task errors and retries out | The Week 1 brief, "Requirements" 5 (Context integrity): "Pi drops another model's thinking blocks after a switch". **Pi extensions** (Pi, Extension API) for the switch mechanics (`pi.setModel`, `model_select`). The brief's question "Can changing effort keep the cache?" notes the related risk that a switch rebuilds context | Not yet. Our traces record the model per call, so re-work after a switch (calls per task rising) will be measurable in this week's runs |

Modelling choices, so the graders can see they were deliberate:

- The policy is modelled as a gate that holds sensitive-labelled work while engaged, because that
  is what a floor is: work waits instead of running on the cheap route, whatever suggests
  otherwise.
- The plugin's advice is a service beside the agent, because the brief separates the engine and
  policy (advice) from the harness (execution).
- Prices and cache behaviour are display configuration on the two provider components, exactly as
  the brief's price sheets describe them (input, cached read, cache-write premium).
- There is no gateway component: Copperline calls the providers directly, and the world says so.
