import type { Tappable } from "@codual/constellation-core";
import { allElements, elementName, type Point, type ScreenElement } from "@codual/constellation-runner";
import { ignoringNumbers } from "./fingerprint.js";

const TEXT_FIELD_ROLES: ReadonlySet<string> = new Set(["searchField", "textField", "textView"]);
const TAPPABLE_ROLES: ReadonlySet<string> = new Set([
  ...TEXT_FIELD_ROLES,
  "button",
  "cell",
  "link",
  "segmentedControl",
  "switch",
  "toggle",
]);
/** Words for actions that could delete, spend, send, publish or end something; matched as whole words. */
const RISKY_WORDS = new RegExp(
  `\\b(${[
    "buy",
    "block",
    "checkout",
    "deactivate",
    "delete",
    "destroy",
    "erase",
    "leave",
    "log out",
    "logout",
    "order",
    "pay",
    "post",
    "purchase",
    "remove",
    "report",
    "reset",
    "send",
    "share",
    "sign out",
    "submit",
    "subscribe",
    "transfer",
    "unsubscribe",
  ].join("|")})\\b`,
  "i",
);
const CAMEL_HUMP = /([a-z])([A-Z])/g;
const ID_SEPARATORS = /[-_.]/g;

/**
 * The same key for an element on every visit: its role and id, else its role and label with numbers ignored. An id
 * is kept whole, since the app chose it, so `option-1` and `option-2` stay two elements.
 */
export const elementKey = (element: ScreenElement) =>
  `${element.role}:${element.id ?? ignoringNumbers(element.label ?? "")}`;

export const isTextField = (element: ScreenElement) => TEXT_FIELD_ROLES.has(element.role);

/** Whether tapping the element could do harm, judged by its label, its id and its name. */
export function isRisky(element: ScreenElement): boolean {
  const words = [element.label, element.id, elementName(element)].map((text) =>
    (text ?? "").replace(CAMEL_HUMP, "$1 $2").replace(ID_SEPARATORS, " "),
  );
  return words.some((text) => RISKY_WORDS.test(text));
}

/** What can be tapped on screen, once each. */
export function tappablesOn(elements: readonly ScreenElement[]): ScreenElement[] {
  const byKey = new Map<string, ScreenElement>();
  for (const element of allElements(elements)) {
    const isTappable = TAPPABLE_ROLES.has(element.role) && (element.id ?? element.label) !== undefined;
    if (isTappable && !byKey.has(elementKey(element))) byKey.set(elementKey(element), element);
  }
  return [...byKey.values()];
}

/** The innermost tappable element under `point`, which is what a tap there presses. */
export const tappableAt = (elements: readonly ScreenElement[], point: Point) =>
  tappablesOn(elements)
    .filter((element) => isUnder(point, element))
    .at(-1);

/** The screen's tappables so far plus any newly on screen: untried, or skipped when risky. Known states stay. */
export function withNewTappables(known: readonly Tappable[], elements: readonly ScreenElement[]): Tappable[] {
  const keys = new Set(known.map((tappable) => tappable.key));
  const added = tappablesOn(elements)
    .filter((element) => !keys.has(elementKey(element)))
    .map(
      (element): Tappable => ({
        key: elementKey(element),
        name: elementName(element),
        state: isRisky(element) ? "skipped-risky" : "untried",
      }),
    );
  return [...known, ...added];
}

export const markTried = (tappables: readonly Tappable[], key: string): Tappable[] =>
  tappables.map((tappable) => (tappable.key === key ? { ...tappable, state: "tried" } : tappable));

export const untried = (tappables: readonly Tappable[]) =>
  tappables.filter((tappable) => tappable.state === "untried");

function isUnder({ x, y }: Point, element: ScreenElement): boolean {
  const [left, top, width, height] = element.frame;
  return x >= left && x <= left + width && y >= top && y <= top + height;
}
