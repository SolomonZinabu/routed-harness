"""guard.py — the tuning wall between held-out ids and everything else.

HELDOUT.md holds the shared held-out task ids (committed unchanged as shared
by the program team). RESULTS.md reports A/B/Best on exactly those ids and
nothing else; tuning happens only on non-held-out ids. This script enforces
that on both ends:

- before a tuning run: `python eval/guard.py --check-config <job.yaml>` fails
  if any task id in the config is held out;
- programmatically: `guard(task_ids)` returns the held-out subset (empty =
  clear to run).

If HELDOUT.md does not exist yet, we WARN and block nothing — but every run
made before it lands must be a tuning/smoke run, never a reported one.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
HELDOUT = REPO / "HELDOUT.md"

# Task ids look like "HKUDS__nanobot-4048" or "olofk__fusesoc-776_interface"
# (org__name-issue, some with a trailing _interface variant suffix).
_ID_RE = re.compile(r"\b([A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+?-\d+(?:_interface)?)\b")


def heldout_ids(path: Path = HELDOUT) -> set[str] | None:
    """Parse HELDOUT.md. None means the file is not there (warn, block nothing)."""
    if not path.exists():
        return None
    text = path.read_text(encoding="utf-8")
    return set(_ID_RE.findall(text))


def _config_task_ids(yaml_path: Path) -> list[str]:
    """Task ids from a job config: `path:` entries (last path segment)
    or `name:` entries, under the tasks list."""
    import json

    try:  # yaml may not be installed in every env; fall back to a tiny scan
        import yaml

        cfg = yaml.safe_load(yaml_path.read_text(encoding="utf-8"))
        ids = []
        for task in cfg.get("tasks", []) or []:
            ref = task.get("path") or task.get("name") or ""
            ids.append(Path(ref).name if "/" in ref or "\\" in ref else ref)
        return ids
    except ImportError:
        ids = []
        for line in yaml_path.read_text(encoding="utf-8").splitlines():
            m = re.match(r"\s*-\s*(?:path|name):\s*(\S+)", line)
            if m:
                ref = m.group(1)
                ids.append(Path(ref).name if "/" in ref or "\\" in ref else ref)
        return ids


def guard(task_ids: list[str], path: Path = HELDOUT) -> set[str]:
    """The held-out ids among task_ids. Empty set = clear to run.

    Prints a warning and returns an empty set when HELDOUT.md is missing
    (the wall cannot be built yet — runs before it lands are tuning runs
    by definition, never reported ones).
    """
    held = heldout_ids(path)
    if held is None:
        print(
            "WARNING: HELDOUT.md not found — cannot check. Runs made now are "
            "tuning/smoke runs and must never appear in RESULTS.md.",
            file=sys.stderr,
        )
        return set()
    return {tid for tid in task_ids if tid in held}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check-config", type=Path, help="job yaml to check")
    args = ap.parse_args()

    if not args.check_config:
        ap.print_help()
        return 2

    ids = _config_task_ids(args.check_config)
    if not ids:
        print(f"no task ids found in {args.check_config}", file=sys.stderr)
        return 2

    clash = guard(ids)
    if clash:
        print(
            "BLOCKED: held-out ids in a tuning config: " + ", ".join(sorted(clash)),
            file=sys.stderr,
        )
        return 1
    print(f"clear: {len(ids)} task id(s), none held out")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
