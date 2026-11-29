import { setTimeout as delay } from "node:timers/promises";
import type { ScreenElement } from "@codual/constellation-runner";
import { appContent } from "./elements.js";
import { screenFingerprint } from "./fingerprint.js";
import { readContent } from "./states.js";

export interface SettleTiming {
  intervalMs: number;
  limitMs: number;
}

const SETTLE: SettleTiming = { intervalMs: 300, limitMs: 5_000 };

/**
 * The app's own elements once two reads in a row show the same screen with the same content (so a list still
 * loading isn't taken as settled), or the last read at the limit.
 */
export async function settledScreen(
  describeScreen: () => Promise<ScreenElement[]>,
  { intervalMs, limitMs }: SettleTiming = SETTLE,
): Promise<ScreenElement[]> {
  const giveUpAt = Date.now() + limitMs;
  let previous = readScreen(await describeScreen());
  for (;;) {
    await delay(intervalMs);
    const current = readScreen(await describeScreen());
    if (current.look === previous.look || Date.now() >= giveUpAt) return current.elements;
    previous = current;
  }
}

/** The app's own elements, and what they look like: the screen's fingerprint and its content. */
function readScreen(raw: readonly ScreenElement[]): { elements: ScreenElement[]; look: string } {
  const elements = appContent(raw);
  return { elements, look: JSON.stringify([screenFingerprint(elements), readContent(elements).key]) };
}
