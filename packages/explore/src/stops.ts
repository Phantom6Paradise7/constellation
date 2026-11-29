/** How many actions one run may take; its time limit is kept by whoever starts it. */
export interface Budget {
  maxActions: number;
  /** Stops after this many actions in a row found no new screen. */
  maxActionsWithoutNewScreen: number;
}

/** Why an exploration ended. */
export type StopReason =
  | { kind: "done"; reason: string }
  | { kind: "all-tried" }
  | { kind: "time-up" }
  | { kind: "actions-spent" }
  | { kind: "nothing-new" }
  | { kind: "sign-in" }
  | { kind: "agent-exited" }
  | { kind: "interrupted" };

/** Each way exploring stops: what to tell the agent and the user, and why elements were left untried. */
const STOPS: Readonly<Record<StopReason["kind"], { sentence: string; leftUntried: string }>> = {
  done: { sentence: "The agent finished:", leftUntried: "the agent finished first" },
  "all-tried": {
    sentence: "Every element on every screen found has been tried or skipped.",
    leftUntried: "",
  },
  "time-up": { sentence: "The time limit was reached.", leftUntried: "ran out of time" },
  "actions-spent": { sentence: "The limit on actions was reached.", leftUntried: "ran out of actions" },
  "nothing-new": {
    sentence: "Recent actions found no new screens.",
    leftUntried: "nothing new was turning up",
  },
  "sign-in": { sentence: "The app asks to sign in.", leftUntried: "stopped at sign-in" },
  "agent-exited": { sentence: "The agent stopped.", leftUntried: "the agent stopped" },
  interrupted: { sentence: "You stopped it.", leftUntried: "you stopped it" },
};

export const describeStop = (stop: StopReason) =>
  stop.kind === "done" ? `${STOPS.done.sentence} ${stop.reason}` : STOPS[stop.kind].sentence;

export const untriedBecause = (stop: StopReason) => STOPS[stop.kind].leftUntried;

/** The budget rule the progress has run into, if any. */
export function budgetStop(
  progress: { actions: number; actionsWithoutNewScreen: number },
  budget: Budget,
): StopReason | undefined {
  if (progress.actions >= budget.maxActions) return { kind: "actions-spent" };
  if (progress.actionsWithoutNewScreen >= budget.maxActionsWithoutNewScreen) return { kind: "nothing-new" };
  return undefined;
}
