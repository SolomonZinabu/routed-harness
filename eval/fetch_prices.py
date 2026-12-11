"""fetch_prices.py — refresh the live price sheet from OpenRouter's public API.

Writes prices/providers-live.json (same shape as providers.json, plus fetchedAt).
The plugin prefers it when ROUTED_PRICES_FILE points at the uploaded copy
(RoutedPi already uploads prices/ into the container). providers.json — the
source of truth for the REPORTED figures — is never touched.

Usage: python eval/fetch_prices.py
"""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
STATIC = REPO / "prices" / "providers.json"
LIVE = REPO / "prices" / "providers-live.json"
API = "https://openrouter.ai/api/v1/models"
WANT = {"z-ai/glm-5.3": "strong", "qwen/qwen3-30b-a3b": "cheap"}


def main() -> int:
    base = json.loads(STATIC.read_text(encoding="utf-8"))
    with urllib.request.urlopen(API, timeout=30) as r:
        data = json.load(r)
    live_ids = {m["id"]: m.get("pricing", {}) for m in data["data"]}
    changed = []
    for entry in base["providers"]:
        slug = "z-ai/glm-5.3" if entry["side"] == "strong" else "qwen/qwen3-30b-a3b"
        pricing = live_ids.get(slug)
        if not pricing:
            print(f"not listed upstream: {slug} (keeping static prices)")
            continue
        fresh = {
            "input": float(pricing.get("prompt", entry["pricesPerToken"]["input"])),
            "output": float(pricing.get("completion", entry["pricesPerToken"]["output"])),
            "cachedRead": float(pricing["input_cache_read"]) if pricing.get("input_cache_read") is not None
            else entry["pricesPerToken"]["cachedRead"],
            "cacheWritePremium": entry["pricesPerToken"]["cacheWritePremium"],
            "cacheLifetimeMin": entry["pricesPerToken"].get("cacheLifetimeMin"),
        }
        if fresh != entry["pricesPerToken"]:
            changed.append((slug, entry["pricesPerToken"], fresh))
        entry["pricesPerToken"] = fresh
    base["fetchedAt"] = datetime.now(timezone.utc).isoformat()
    LIVE.write_text(json.dumps(base, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for slug, old, new in changed:
        print(f"CHANGED {slug}: in {old['input']}->{new['input']} out {old['output']}->{new['output']} cached {old['cachedRead']}->{new['cachedRead']}")
    if not changed:
        print("no price changes; sheet refreshed with a new fetchedAt")
    print(f"written: {LIVE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
