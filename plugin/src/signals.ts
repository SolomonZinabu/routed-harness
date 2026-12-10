// Signals from the run itself: at least two step-up signals, and an explicit
// step-down rule (mirrored in the policy file so a non-engineer can read them).

export interface SignalState {
  failedCommandsInARow: number;
  failingTests: boolean;
  sameRegionEdits: number;   // edits to the same region without progress
  turnsWithoutProgress: number;
  cleanTurnsAtHighTier: number;
}

export function activeSignals(s: SignalState): string[] {
  const out: string[] = [];
  if (s.failedCommandsInARow >= 1) out.push(`failed-command x${s.failedCommandsInARow}`);
  if (s.failingTests) out.push("failing-tests");
  if (s.sameRegionEdits >= 3) out.push(`repeat-edits x${s.sameRegionEdits}`);
  if (s.turnsWithoutProgress >= 3) out.push("no-progress");
  return out;
}

/** The explicit step-down rule: two clean turns at the higher tier. */
export function shouldStepDown(s: SignalState): boolean {
  return s.cleanTurnsAtHighTier >= 2 && activeSignals(s).length === 0;
}
