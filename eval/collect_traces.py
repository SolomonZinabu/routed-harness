"""collect_traces.py — copy decision records out of job dirs into traces/.

Harbor bind-mounts the trial dir into the container at /logs, so the plugin's
decision records land at jobs/<job>/<trial>/agent/routed-decisions.jsonl on the
host. This copies each one to traces/<job>__<trial>.jsonl (the committed
deliverable) and prints one line per copy. Rerunning overwrites only its own
outputs; it never touches run dirs.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TRACES = REPO / "traces"


def main(argv: list[str]) -> int:
    job_dirs = [Path(a) for a in argv[1:]] or sys.exit(__doc__)
    TRACES.mkdir(exist_ok=True)
    copied = 0
    for arg in job_dirs:
        job = REPO / arg if not arg.is_absolute() else arg
        for src in sorted(job.glob("*/agent/routed-decisions.jsonl")):
            trial = src.parts[-3]
            dst = TRACES / f"{job.name}__{trial}.jsonl"
            shutil.copyfile(src, dst)
            print(f"{src} -> {dst}")
            copied += 1
    if copied == 0:
        print("no routed-decisions.jsonl found (A/B runs write none; Best runs do)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
