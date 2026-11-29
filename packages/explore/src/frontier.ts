import type { Link, Tappable } from "@codual/constellation-core";
import { untried } from "./tappables.js";

/** The nearest other screen with untried elements, and the link triggers that lead there. */
export interface Frontier {
  screen: string;
  untried: number;
  steps: string[];
}

/**
 * A shortest way, over the links seen so far, from `start` to a screen with something untried; undefined when none
 * is reachable. Ties go to the trigger first in text order, so the hint is the same on every run.
 */
export function nearestFrontier(
  start: string,
  tappablesByScreen: ReadonlyMap<string, readonly Tappable[]>,
  links: readonly Link[],
): Frontier | undefined {
  const linksFrom = new Map<string, Link[]>();
  for (const link of [...links].sort(byTrigger)) {
    const fromHere = linksFrom.get(link.from) ?? [];
    fromHere.push(link);
    linksFrom.set(link.from, fromHere);
  }
  const stepsTo = new Map<string, string[]>([[start, []]]);
  const queue = [start];
  for (let screen = queue.shift(); screen !== undefined; screen = queue.shift()) {
    const steps = stepsTo.get(screen) ?? [];
    const count = untried(tappablesByScreen.get(screen) ?? []).length;
    if (screen !== start && count > 0) return { screen, untried: count, steps };
    for (const link of linksFrom.get(screen) ?? []) {
      if (stepsTo.has(link.to)) continue;
      stepsTo.set(link.to, [...steps, link.trigger]);
      queue.push(link.to);
    }
  }
  return undefined;
}

// By UTF-16 code unit rather than locale, so every machine picks the same way.
const byTrigger = (a: Link, b: Link) => (a.trigger < b.trigger ? -1 : a.trigger > b.trigger ? 1 : 0);

/** Whether every element on every screen seen has been tried or skipped. */
export const nothingUntried = (tappablesByScreen: ReadonlyMap<string, readonly Tappable[]>) =>
  [...tappablesByScreen.values()].every((tappables) => untried(tappables).length === 0);
