import { viewTitles } from "./code-words.js";
import type { CodeCoverage, UnreachedView } from "./schema.js";

/** What follows the screens the map is missing, so people know they'll be looked for. */
export const LOOKS_NEXT_TIME = "Constellation looks for them the next time it explores.";

/** Folders named for what kind of code is in them, not for a part of the app. */
const GENERIC_FOLDERS: ReadonlySet<string> = new Set([
  "app",
  "code",
  "components",
  "screens",
  "shared",
  "source",
  "sources",
  "src",
  "ui",
  "view",
  "views",
]);
/** A file this many folders down or fewer is in the app's top folder, which names the app, not a part of it. */
const TOP_FOLDER_DEPTH = 2;
const ACRONYM = /^[A-Z]{2,}$/;

/**
 * What the map is missing, for people: "Missing 21 screens: Activity tab, Donate form and 10 more",
 * naming at most `shown` areas. An area is the folder a screen's file is in, or the screen itself when its folder says nothing
 * about the app, such as `Views` or the app's top folder.
 */
export function missingText({ unreached }: CodeCoverage, shown: number): string {
  const areas = missingAreas(unreached);
  const screens = unreached.length === 1 ? "1 screen" : `${unreached.length} screens`;
  const more = areas.length > shown ? ` and ${areas.length - shown} more` : "";
  return `Missing ${screens}: ${areas.slice(0, shown).join(", ")}${more}.`;
}

/** The parts of the app the missing screens are in, each once, in the order the screens come. */
export function missingAreas(unreached: readonly UnreachedView[]): string[] {
  const titles = viewTitles(unreached.map((view) => view.view));
  return [
    ...new Set(unreached.map((view, index) => folderArea(view.source.file) ?? titles[index] ?? view.view)),
  ];
}

function folderArea(file: string): string | undefined {
  const folders = file.split("/").slice(0, -1);
  const folder = folders.at(-1);
  if (folder === undefined || folders.length < TOP_FOLDER_DEPTH) return undefined;
  return GENERIC_FOLDERS.has(folder.toLowerCase()) ? undefined : sentenceCase(folder);
}

/** "Activity Tab" and "account Settings" read "Activity tab" and "Account settings"; an acronym such as "URL" stays. */
const sentenceCase = (text: string) =>
  text
    .split(" ")
    .map((word, index) => (ACRONYM.test(word) ? word : casedWord(word.toLowerCase(), index === 0)))
    .join(" ");

const casedWord = (word: string, isFirst: boolean) =>
  isFirst ? word.charAt(0).toUpperCase() + word.slice(1) : word;
