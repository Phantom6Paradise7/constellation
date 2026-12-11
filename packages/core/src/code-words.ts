import type { CodeCoverage } from "./schema.js";

const NAME_PARTS = /[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g;
/** Every SwiftUI and Compose screen is a view, so the word says nothing about it. */
const GENERIC_LAST_PART = "View";

/** A code view's name for people: `GameScreen` reads "Game screen", `SettingsView` reads "Settings". */
export function viewTitle(view: string): string {
  const parts = view.match(NAME_PARTS) ?? [view];
  const kept = parts.length > 1 && parts.at(-1) === GENERIC_LAST_PART ? parts.slice(0, -1) : parts;
  return kept.map((part, index) => (index === 0 || isAcronym(part) ? part : part.toLowerCase())).join(" ");
}

const isAcronym = (part: string) => part.length > 1 && part === part.toUpperCase();

/** What the map still lacks of the code's SwiftUI screens: "3 SwiftUI screens in your code aren't on the map yet". */
export function coverageText({ unreached }: CodeCoverage): string {
  if (unreached.length === 0) return "Every SwiftUI screen in your code is on the map";
  const screens = unreached.length === 1 ? "1 SwiftUI screen" : `${unreached.length} SwiftUI screens`;
  return `${screens} in your code ${unreached.length === 1 ? "isn't" : "aren't"} on the map yet`;
}

/** A prefix in capitals on the code's names, such as `WMF` in `WMFHistoryView`, then the rest of the name. */
const CAPITALS_PREFIX = /^([A-Z]{2,4})(?=[A-Z][a-z])/;
/** A prefix counts as the app's own once at least this share of the names, and two of them, carry it, and no other
 * prefix is as common. */
const MIN_PREFIX_SHARE = 0.5;
const MIN_PREFIXED = 2;

/**
 * Titles for a list of code views, as `viewTitle` gives them, without a prefix in capitals most of them share (an
 * app's own, such as `WMF`): `WMFHistoryView` reads "History". A prefix only a few carry, such as `URL`, stays.
 */
export function viewTitles(views: readonly string[]): string[] {
  const prefixes = views.map((view) => CAPITALS_PREFIX.exec(view)?.[1]);
  const counts = new Map<string, number>();
  for (const prefix of prefixes) if (prefix !== undefined) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  const [[shared, count = 0] = [], [, runnerUp = 0] = []] = [...counts].sort((a, b) => b[1] - a[1]);
  const isShared =
    shared !== undefined &&
    count >= MIN_PREFIXED &&
    count >= views.length * MIN_PREFIX_SHARE &&
    count > runnerUp;
  return views.map((view, index) =>
    viewTitle(isShared && prefixes[index] === shared ? view.slice(shared.length) : view),
  );
}
