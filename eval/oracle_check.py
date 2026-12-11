"""oracle_check.py — the trust machine.

Re-verifies EVERY number that will appear in RESULTS.md, offline, from
committed artifacts only. No model is called; nothing is recomputed from
memory. A number with no artifact behind it scores zero; a fabricated number
disqualifies. This script exists so neither can happen silently.

Inputs (all committed / commit-able artifacts):
  jobs/<job>/<trial>/result.json            -> verifier_result.rewards.reward,
                                                config.agent.model_name
  jobs/<job>/<trial>/agent/trajectory.json  -> final_metrics token counts
  jobs/<job>/<trial>/agent/routed-decisions.jsonl (Best runs) -> decisions
  prices/providers.json                     -> sourced list prices per token

Cost formula per trial (list prices, USD):
  fresh_input = prompt - cached
  cost = fresh_input*input + cached*cachedRead + completion*output

USAGE
  compute:   python eval/oracle_check.py jobs/smoke-a7 [more dirs...]
  claims:    python eval/oracle_check.py --claims RESULTS.md
             RESULTS.md tags claims as HTML comments next to the figure:
             <!-- oracle:a_cost=1.93 -->
             The oracle recomputes each key from the job dirs named in the
             file and prints MATCH / DIFFERS per claim plus a final count.
Exit code: 0 all match, 1 any DIFFERS or any claim not derivable.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
PRICES = REPO / "prices" / "providers.json"

CLAIM_RE = re.compile(r"<!--\s*oracle:([A-Za-z0-9_]+)=([0-9.]+)\s*-->")
JOB_DIR_RE = re.compile(r"\b(jobs/[A-Za-z0-9_.\-]+)")


def load_prices() -> dict[str, dict]:
    data = json.loads(PRICES.read_text(encoding="utf-8"))
    return {pool["modelId"]: pool["pricesPerToken"] for pool in data["providers"]}


def trial_figures(trial_dir: Path, prices: dict[str, dict]) -> dict:
    """One trial's checkable figures, straight from its artifacts."""
    result = json.loads((trial_dir / "result.json").read_text(encoding="utf-8"))
    traj_path = trial_dir / "agent" / "trajectory.json"
    if not traj_path.exists():
        # infra-dead before the agent ran (no trajectory): zero usage, no reward
        return {
            "trial": trial_dir.name,
            "model": result["config"]["agent"]["model_name"],
            "reward": None, "errored": True,
            "prompt": 0, "cached": 0, "fresh": 0, "completion": 0, "cost": 0.0,
        }
    traj = json.loads(traj_path.read_text(encoding="utf-8"))
    fm = traj["final_metrics"]
    model = result["config"]["agent"]["model_name"]
    p = prices[model]
    prompt = fm["total_prompt_tokens"]
    cached = fm.get("total_cached_tokens", 0)
    completion = fm["total_completion_tokens"]
    fresh = prompt - cached
    cost = fresh * p["input"] + cached * p.get("cachedRead", p["input"]) + completion * p["output"]
    fig = {
        "trial": trial_dir.name,
        "model": model,
        "reward": (result.get("verifier_result") or {}).get("rewards", {}).get("reward"),
        "errored": bool(result.get("exception_info")),
        "prompt": prompt, "cached": cached, "fresh": fresh, "completion": completion,
        "cost": cost,
    }
    decisions = trial_dir / "agent" / "routed-decisions.jsonl"
    if decisions.exists():
        records = [json.loads(l) for l in decisions.read_text(encoding="utf-8").splitlines() if l.strip()]
        filled = [r for r in records if r.get("actualUsage")]
        fig["decisions"] = len(records)
        fig["decisions_with_actual"] = len(filled)
        fig["switch_decisions"] = sum(1 for r in records if r.get("estimate"))
    return fig


def job_figures(job_dir: Path, prices: dict[str, dict]) -> dict:
    trials = sorted(p for p in job_dir.iterdir() if p.is_dir() and (p / "result.json").exists())
    figs = [trial_figures(t, prices) for t in trials]
    rewards = [f["reward"] for f in figs if f["reward"] is not None]
    return {
        "job": job_dir.name,
        "trials": figs,
        "n_scored": len(rewards),
        "mean_reward": sum(rewards) / len(rewards) if rewards else None,
        "total_cost": sum(f["cost"] for f in figs),
    }


def job_key(job_dir: Path) -> str:
    """smoke-a7 / config-a-run2 -> a; smoke-b1 -> b; smoke-best1 -> best."""
    name = job_dir.name.lower()
    if "best" in name:
        return "best"
    m = re.search(r"[-_]a\d*\b|\bsmoke-a\b", name)
    if m:
        return "a"
    m = re.search(r"[-_]b\d*\b|\bsmoke-b\b", name)
    if m:
        return "b"
    return name


def compute(job_dirs: list[Path]) -> dict[str, dict]:
    prices = load_prices()
    totals: dict[str, dict] = {}
    for jd in job_dirs:
        if not jd.is_absolute():
            jd = REPO / jd
        jf = job_figures(jd, prices)
        key = job_key(jd)
        agg = totals.setdefault(key, {"cost": 0.0, "reward_sum": 0.0, "reward_n": 0, "jobs": []})
        agg["cost"] += jf["total_cost"]
        if jf["mean_reward"] is not None:
            agg["reward_sum"] += jf["mean_reward"] * jf["n_scored"]
            agg["reward_n"] += jf["n_scored"]
        agg["jobs"].append(jf["job"])
        for f in jf["trials"]:
            line = (f"  {f['trial']}: reward={f['reward']} model={f['model']} "
                    f"prompt={f['prompt']} cached={f['cached']} out={f['completion']} "
                    f"cost=${f['cost']:.4f}")
            if "decisions" in f:
                line += (f" decisions={f['decisions']} (actual filled: {f['decisions_with_actual']}, "
                         f"priced switches: {f['switch_decisions']})")
            print(line)
    for key, agg in sorted(totals.items()):
        mean = agg["reward_sum"] / agg["reward_n"] if agg["reward_n"] else float("nan")
        print(f"{key}: mean_reward={mean:.3f} cost=${agg['cost']:.4f} "
              f"jobs={','.join(agg['jobs'])}")
    return totals


def check_claims(results_md: Path) -> int:
    text = results_md.read_text(encoding="utf-8")
    if not text.strip():
        print(f"{results_md} is empty — nothing to verify yet")
        return 0
    job_dirs = [REPO / m for m in JOB_DIR_RE.findall(text)]
    if not job_dirs:
        print(f"no jobs/ dirs referenced in {results_md} — cannot derive any claim")
        return 1
    totals = compute(sorted(set(job_dirs)))
    claims = CLAIM_RE.findall(text)
    if not claims:
        print(f"no <!-- oracle:key=value --> claims tagged in {results_md}")
        return 0
    ok = 0
    for key, value in claims:
        expected = float(value)
        derived = None
        if key.endswith("_cost"):
            derived = totals.get(key[: -len("_cost")], {}).get("cost")
        elif key.endswith("_reward"):
            agg = totals.get(key[: -len("_reward")])
            if agg and agg["reward_n"]:
                derived = agg["reward_sum"] / agg["reward_n"]
        if derived is None:
            print(f"DIFFERS  {key}={expected}: NOT DERIVABLE from the named run dirs")
            continue
        # claims are printed rounded; compare at the printed precision
        if abs(derived - expected) <= max(0.00005, abs(expected) * 1e-4):
            print(f"MATCH    {key}={expected} (derived {derived:.6f})")
            ok += 1
        else:
            print(f"DIFFERS  {key}={expected} (derived {derived:.6f})")
    bad = len(claims) - ok
    print(f"\n{ok} claims match, {bad} differ.")
    print("No model was called.")
    return 0 if bad == 0 else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("job_dirs", nargs="*", type=Path, help="job dirs to compute figures for")
    ap.add_argument("--claims", type=Path, help="RESULTS.md with <!-- oracle:key=value --> tags")
    args = ap.parse_args()
    if args.claims:
        return check_claims(args.claims)
    if not args.job_dirs:
        ap.print_help()
        return 2
    compute(args.job_dirs)
    print("No model was called.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
