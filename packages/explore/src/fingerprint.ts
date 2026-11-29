import { createHash } from "node:crypto";
import { allElements, elementName, type ScreenElement } from "@codual/constellation-runner";
import { backButton, barContents, HAS_DIGIT, isReadableText, outsideLists } from "./elements.js";

const FINGERPRINT_LENGTH = 12;
const DIGITS = /\d+/g;
/** A control's label longer than this reads as content, such as a message, rather than its name. */
const MAX_NAME_WORDS = 4;
/** A title-sized line of text, in points: a heading the screen shows in place of a navigation bar. */
const HEADING_MIN_HEIGHT = 28;
const UNTITLED = "Untitled screen";
/** Roles of the controls that make up a screen; other roles (text, images, containers) are content. */
const CONTROL_ROLES: ReadonlySet<string> = new Set([
  "button",
  "link",
  "searchField",
  "secureTextField",
  "segmentedControl",
  "switch",
  "textField",
  "textView",
  "toggle",
]);

/** What a screen is, whatever it shows: its title, its bars' buttons, and its own controls. */
export interface Skeleton {
  title: string | undefined;
  bars: string[];
  controls: string[];
}

/**
 * The parts of a screen that stay put while its content changes. Text, counts, list items and anything that floats
 * over the screen without controls of its own (a tooltip, a toast) are left out, so they never make a new screen.
 */
export function screenSkeleton(elements: readonly ScreenElement[]): Skeleton {
  const back = backButton(elements);
  const inBars = new Set(barContents(elements));
  const barButtons = [...inBars].filter((element) => isControl(element) && element !== back);
  const shownTitle = screenTitle(elements);
  const title = shownTitle === undefined ? undefined : ignoringNumbers(shownTitle);
  // A label can change with the state (Copy code, then Copied) where an id can't, so a titled screen is known by ids.
  const controls = ownControls(elements).filter(
    (element) => !inBars.has(element) && (title === undefined || element.id !== undefined),
  );
  return {
    title,
    bars: sortedNames(barButtons),
    controls: sortedNames(controls),
  };
}

/** The same id for the same skeleton, so a screen keeps its id across visits and runs. */
export function screenFingerprint(elements: readonly ScreenElement[]): string {
  const { title, bars, controls } = screenSkeleton(elements);
  const text = JSON.stringify([title ?? "", bars, controls]);
  return createHash("sha256").update(text).digest("hex").slice(0, FINGERPRINT_LENGTH);
}

/** The navigation bar's title, else a title-sized heading; undefined when the screen has neither. */
export function screenTitle(elements: readonly ScreenElement[]): string | undefined {
  const all = allElements(elements);
  const bar = all.find((element) => element.role === "navigationBar");
  const barTitle = bar?.label ?? bar?.id;
  if (barTitle !== undefined) return barTitle;
  return readingOrder(outsideLists(elements).filter(isReadableText)).find(
    (element) => element.frame[3] >= HEADING_MIN_HEIGHT,
  )?.label;
}

/** A short name for people: the screen's title, else its most prominent text, else its first control. */
export function screenName(elements: readonly ScreenElement[]): string {
  const title = screenTitle(elements);
  if (title !== undefined) return title;
  const texts = readingOrder(allElements(elements).filter(isReadableText));
  const tallest = Math.max(...texts.map((element) => element.frame[3]));
  const prominent = texts.find((element) => element.frame[3] === tallest)?.label;
  if (prominent !== undefined) return prominent;
  const control = ownControls(elements)[0];
  return control === undefined ? UNTITLED : elementName(control);
}

/** Text with every number read as the same, so a count changing doesn't make it different. */
export const ignoringNumbers = (text: string) => text.replace(DIGITS, "#");

/** The screen's controls outside any list item, each with a name that stays the same. */
const ownControls = (elements: readonly ScreenElement[]) =>
  outsideLists(elements).filter((element) => isControl(element) && stableName(element) !== "");

export const isControl = (element: ScreenElement) => CONTROL_ROLES.has(element.role);

const sortedNames = (elements: readonly ScreenElement[]) =>
  [...new Set(elements.map((element) => `${element.role}:${stableName(element)}`))].sort();

/** The id the app gave the element, else its label when that reads like a fixed name rather than content. */
function stableName(element: ScreenElement): string {
  if (element.id !== undefined) return ignoringNumbers(element.id);
  const label = element.label ?? "";
  return HAS_DIGIT.test(label) || label.split(" ").length > MAX_NAME_WORDS ? "" : label;
}

const readingOrder = (elements: readonly ScreenElement[]) =>
  [...elements].sort((a, b) => a.frame[1] - b.frame[1] || a.frame[0] - b.frame[0]);
