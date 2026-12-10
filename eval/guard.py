"""guard.py — refuses to run Best on a held-out id.

Tuning runs must stay out of RESULTS.md; this checks a task id against
HELDOUT.md before a Best/tuning run starts, and fails loudly if a held-out id
appears in a tuning task list.

TODO (guard): implement once HELDOUT.md lands (Friday).
"""
