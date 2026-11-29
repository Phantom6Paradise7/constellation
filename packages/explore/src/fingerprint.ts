import { createHash } from "node:crypto";
import { allElements, type ScreenElement } from "@codual/constellation-runner";

const FINGERPRINT_LENGTH = 12;
const DIGITS = /\d+/g;
const HAS_DIGIT = /\d/;
/** A control's label longer than this reads as content, such as a message, rather than its name. */
const MAX_NAME_WORDS = 4;
const MAX_NAME_LENGTH = 40;
/** Roles whose label names what the screen offers; other labels (text, cells, values) are content that changes. */
const NAMING_ROLES: ReadonlySet<string> = new Set([
  "alert",
  "button",
  "link",
  "navigationBar",
  "searchField",
  "secureTextField",
  "segmentedControl",
  "switch",
  "tabBar",
  "textField",
  "toggle",
]);

/**
 * The same id for the same screen whatever its data: built from roles and the names of controls, ignoring labels
 * that carry content (numbers, dates, long text, anything inside a row) and counting each repeated part once, so a
 * list of 3 and a list of 30 are one screen.
 */
export function screenFingerprint(elements: readonly ScreenElement[]): string {
  return createHash("sha256").update(shape(elements, false)).digest("hex").slice(0, FINGERPRINT_LENGTH);
}

function shape(elements: readonly ScreenElement[], isInsideRow: boolean): string {
  return [...new Set(elements.map((element) => elementShape(element, isInsideRow)))].join(",");
}

function elementShape(element: ScreenElement, isInsideRow: boolean): string {
  const name = isInsideRow || !NAMING_ROLES.has(element.role) ? "" : stableName(element);
  const inRow = isInsideRow || element.role === "cell";
  const children = element.children.length === 0 ? "" : `(${shape(element.children, inRow)})`;
  return `${element.role}:${name}${children}`;
}

/** The id the app gave the element, else its label when that reads like a fixed name rather than content. */
function stableName(element: ScreenElement): string {
  if (element.id !== undefined) return ignoringNumbers(element.id);
  const label = element.label ?? "";
  return HAS_DIGIT.test(label) || label.split(" ").length > MAX_NAME_WORDS ? "" : label;
}

/** Text with every number read as the same, so a count changing doesn't make it different. */
export const ignoringNumbers = (text: string) => text.replace(DIGITS, "#");

/** A short name for people: the navigation bar's title, else the first short text on screen. */
export function screenName(elements: readonly ScreenElement[], fallback: string): string {
  const all = allElements(elements);
  const title = all.find((element) => element.role === "navigationBar" && element.label !== undefined);
  const text = all.find(
    (element) =>
      element.role === "text" && element.label !== undefined && element.label.length <= MAX_NAME_LENGTH,
  );
  return title?.label ?? text?.label ?? fallback;
}
