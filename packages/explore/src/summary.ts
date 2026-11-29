import type { Screen } from "@codual/constellation-core";
import type { Spend } from "./agents.js";
import { describeStop, untriedBecause } from "./exploration.js";
import type { ExploreResult } from "./explore.js";

const SKIPPED_REASON = "risky, skipped on purpose";

/** What the run found, why it stopped, and what each screen still has left, for the user. */
export function formatSummary({ stop, map, actions, seconds, spend, mapFile }: ExploreResult): string {
  const lines = [
    `Explored for ${duration(seconds)}: ${map.screens.length} screens, ${map.links.length} links, ${actions} actions, ${spent(spend)}.`,
    describeStop(stop),
  ];
  const left = map.screens.flatMap((screen) => leftOn(screen, untriedBecause(stop)));
  if (left.length > 0) lines.push("Left on each screen:", ...left);
  lines.push(`Map: ${mapFile}`);
  return lines.join("\n");
}

function leftOn(screen: Screen, untriedReason: string): string[] {
  const named = (state: string) =>
    screen.tappables.filter((tappable) => tappable.state === state).map((tappable) => tappable.name);
  const parts = [
    ...listed("untried", named("untried"), untriedReason),
    ...listed("skipped", named("skipped-risky"), SKIPPED_REASON),
  ];
  return parts.length === 0 ? [] : [`  ${screen.name}: ${parts.join("; ")}`];
}

const listed = (label: string, names: readonly string[], reason: string) =>
  names.length === 0 ? [] : [`${label} ${names.join(", ")} (${reason})`];

function spent(spend: Spend | undefined): string {
  if (spend === undefined) return "cost unknown";
  if ("usd" in spend) return `cost $${spend.usd.toFixed(2)}`;
  return `${Math.round(spend.tokens / 1000)}k tokens (the agent didn't report a cost)`;
}

const duration = (seconds: number) =>
  seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`;
