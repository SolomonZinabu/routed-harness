"""oracle_check.py — the trust machine.

Re-verifies EVERY number in RESULTS.md offline from committed artifacts:
- prices/providers.json (list prices) x runs/ provider-reported usage == the
  cost figures in RESULTS.md,
- traces/ decisions are complete (estimate + actual usage per decision),
- no model is called by this script; nothing is recomputed from memory.

Prints one line per claim: MATCH or DIFFERS, and a final count.
A number with no run file or trace behind it scores zero; a fabricated number
disqualifies. This script exists so neither can happen silently.

TODO (oracle_check): implement the checks against the real Harbor run output
format once the first A/B/Best runs land.
"""

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


def main() -> int:
    prices = json.loads((REPO / "prices" / "providers.json").read_text())
    if prices.get("decidedOn") is None:
        print("pool not decided yet; nothing to verify")
        return 1
    raise NotImplementedError("checks land with the first runs")


if __name__ == "__main__":
    sys.exit(main())
