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

/** How much of the code's screens the map reached: "Found 6 of 7 screens in your code". */
export const coverageText = ({ views, unreached }: CodeCoverage) =>
  `Found ${views - unreached.length} of ${views} screens in your code`;
