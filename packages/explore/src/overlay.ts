import { allElements, elementName, type ScreenElement } from "@codual/constellation-runner";
import { isReadableText, pathTo, screenSize } from "./elements.js";
import { ignoringNumbers, isControl, screenTitle } from "./fingerprint.js";

const LIST_ROLES: ReadonlySet<string> = new Set(["collection", "table"]);

/**
 * Whether the screen shows only a menu floating over the one beneath: no title, and every control and line of text
 * on it sits in a row of one list narrower than the screen.
 */
export function isOverlay(elements: readonly ScreenElement[]): boolean {
  if (screenTitle(elements) !== undefined) return false;
  const width = screenSize(elements).width;
  const shown = allElements(elements).filter((element) => isControl(element) || isReadableText(element));
  const [first] = shown;
  if (first === undefined || !shown.some(isControl)) return false;
  const menu = pathTo(elements, first)?.find(
    (element) => LIST_ROLES.has(element.role) && element.frame[2] < width,
  );
  if (menu === undefined) return false;
  const inRows = new Set(
    menu.children.filter((row) => row.role === "cell").flatMap((row) => allElements(row.children)),
  );
  return shown.every((element) => inRows.has(element));
}

/** The overlay's state key: what it offers, such as `menu: Copy code, Leave table`. */
export function overlayKey(elements: readonly ScreenElement[]): string {
  const names = allElements(elements).filter(isControl).map(elementName);
  return ignoringNumbers(`menu: ${[...new Set(names)].join(", ")}`);
}
