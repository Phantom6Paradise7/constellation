import type { Tappable } from "@codual/constellation-core";
import { allElements, elementName, type Point, type ScreenElement } from "@codual/constellation-runner";
import { barContents, isSheetGrabber, pathTo } from "./elements.js";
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
/** How the system reads the checkmark on a chosen option. */
const CHOSEN_MARK = "Selected";
/** Containers whose buttons are options of one choice. */
const CHOICE_ROLES: ReadonlySet<string> = new Set(["picker", "segmentedControl"]);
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

const isTappable = (element: ScreenElement) =>
  TAPPABLE_ROLES.has(element.role) && (element.id ?? element.label) !== undefined;

/**
 * What is worth trying on screen, by `tappableKey`: one option of each group (a harmless one if any), and no sheet
 * handle or option already chosen, since tapping those shows nothing new.
 */
export function tappablesOn(elements: readonly ScreenElement[]): Map<string, ScreenElement> {
  const chosen = chosenElements(elements);
  const groups = optionGroups(elements, chosen);
  const isWorthTrying = (element: ScreenElement) =>
    isTappable(element) && !isSheetGrabber(element) && !chosen.has(element);
  const byKey = new Map<string, ScreenElement>();
  for (const element of allElements(elements).filter(isWorthTrying)) {
    const key = groups.get(element) ?? elementKey(element);
    const kept = byKey.get(key);
    if (kept === undefined || (isRisky(kept) && !isRisky(element))) byKey.set(key, element);
  }
  return byKey;
}

/** The key trying `element` marks as tried: its option group's, else its own. */
export const tappableKey = (elements: readonly ScreenElement[], element: ScreenElement) =>
  optionGroups(elements, chosenElements(elements)).get(element) ?? elementKey(element);

/** The elements holding the system's checkmark (which it reads as "Selected"), found in one pass from the leaves up. */
function chosenElements(elements: readonly ScreenElement[]): Set<ScreenElement> {
  const chosen = new Set<ScreenElement>();
  const holdsMark = (element: ScreenElement): boolean => {
    let holds = false;
    for (const child of element.children) {
      const childHolds = holdsMark(child);
      holds ||= childHolds || (child.role === "image" && child.label === CHOSEN_MARK);
    }
    if (holds) chosen.add(element);
    return holds;
  };
  for (const element of elements) holdsMark(element);
  return chosen;
}

/**
 * Buttons in one container whose ids differ only after the last dash (`deck-classic`, `deck-vintage`) are options of
 * one setting when they show they are a choice: one is chosen, or they sit in a picker or segmented control. Trying
 * one tries the group. Buttons in a navigation or tab bar go to different places, so never group.
 */
function optionGroups(
  elements: readonly ScreenElement[],
  chosen: ReadonlySet<ScreenElement>,
): Map<ScreenElement, string> {
  const inBars = new Set(barContents(elements));
  const groups = new Map<ScreenElement, string>();
  for (const parent of allElements(elements)) {
    const isPicker = CHOICE_ROLES.has(parent.role);
    const byPrefix = new Map<string, ScreenElement[]>();
    for (const child of parent.children) {
      const prefix = optionPrefix(child);
      if (prefix === undefined || inBars.has(child)) continue;
      const members = byPrefix.get(prefix) ?? [];
      members.push(child);
      byPrefix.set(prefix, members);
    }
    for (const [prefix, members] of byPrefix) {
      const isChoice = isPicker || members.some((member) => chosen.has(member));
      if (!isChoice || new Set(members.map((member) => member.id)).size < 2) continue;
      for (const member of members) groups.set(member, `options:${prefix}`);
    }
  }
  return groups;
}

function optionPrefix(element: ScreenElement): string | undefined {
  const cut = element.role === "button" ? (element.id?.lastIndexOf("-") ?? -1) : -1;
  return cut > 0 ? element.id?.slice(0, cut) : undefined;
}

/** The innermost tappable element under `point`, which is what a tap there presses; repeats count, too. */
export const tappableAt = (elements: readonly ScreenElement[], point: Point) =>
  allElements(elements)
    .filter((element) => isTappable(element) && isUnder(point, element))
    .at(-1);

/** What pressing `target` presses: the nearest tappable element around it, or itself. */
export const controlAround = (elements: readonly ScreenElement[], target: ScreenElement) =>
  (pathTo(elements, target) ?? []).filter(isTappable).at(-1) ?? target;

/** The screen's tappables so far plus any newly on screen: untried, or skipped when risky. Known states stay. */
export function withNewTappables(known: readonly Tappable[], elements: readonly ScreenElement[]): Tappable[] {
  const keys = new Set(known.map((tappable) => tappable.key));
  const added = [...tappablesOn(elements)]
    .filter(([key]) => !keys.has(key))
    .map(
      ([key, element]): Tappable => ({
        key,
        name: elementName(element),
        state: isRisky(element) ? "skipped-risky" : "untried",
        action: isTextField(element) ? "type" : "tap",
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
