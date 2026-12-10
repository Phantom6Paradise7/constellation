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

/** How many of the code's SwiftUI screens the map reached: "Reached 6 of the 7 SwiftUI screens in your code". */
export const coverageText = ({ views, unreached }: CodeCoverage) =>
  `Reached ${views - unreached.length} of the ${views} SwiftUI screens in your code`;
