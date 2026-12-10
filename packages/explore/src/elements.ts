import { allElements, type ScreenElement } from "@codual/runner";

/** A back button sits in the leading part of the navigation bar. */
const LEADING_SHARE = 1 / 3;
/** The system's typing bar (predictions, dictation) sits this far above the keyboard, outside its element. */
const INPUT_BAR_HEIGHT = 50;
/** Elements the system adds over the app, by their fixed ids: the area around a part-height sheet. */
const SYSTEM_IDS: ReadonlySet<string> = new Set(["PopoverDismissRegion"]);
/** The handle the system draws at the top of a sheet; dragging it down dismisses the sheet. */
const SHEET_GRABBER = "Sheet Grabber";
/** What a button that only leaves its screen is called; a label must match one whole, in any case. */
const DISMISS_LABELS: ReadonlySet<string> = new Set(["cancel", "close", "done", "not now"]);
const BAR_ROLES: ReadonlySet<string> = new Set(["navigationBar", "tabBar"]);
/** Whole parts of an id that mark one item of a list, such as `group-row`. */
const LIST_ITEM_PARTS: ReadonlySet<string> = new Set(["cell", "item", "row"]);
const ID_PARTS = /[-_.\s]+/;
/** Text longer than this reads as content, such as a message, rather than a name. */
const MAX_NAME_LENGTH = 40;
export const HAS_DIGIT = /\d/;
const HAS_LETTER = /\p{L}/u;
/** One word in capitals, with no lowercase letters, such as PRIMARY or 363ZQM; not a word in a script without capitals. */
const SINGLE_CAPITALS_WORD = /^(?=.*\p{Lu})[^\p{Ll}\s]+$/u;

/**
 * The app's own elements: without the keyboard, the typing bar and buttons the system shows with it, or the area
 * around a sheet. They come and go over the same screen, and aren't the app's to explore.
 */
export function appContent(elements: readonly ScreenElement[]): ScreenElement[] {
  const keyboardTop = allElements(elements).find((element) => element.role === "keyboard")?.frame[1];
  const isSystem = (element: ScreenElement) =>
    element.role === "keyboard" ||
    (element.id !== undefined && SYSTEM_IDS.has(element.id)) ||
    (keyboardTop !== undefined && element.frame[1] >= keyboardTop - INPUT_BAR_HEIGHT);
  const keep = (list: readonly ScreenElement[]): ScreenElement[] =>
    list.flatMap((element) => (isSystem(element) ? [] : [{ ...element, children: keep(element.children) }]));
  return keep(elements);
}

/** The navigation bar's leading button, which goes back on a pushed screen. */
export function backButton(elements: readonly ScreenElement[]): ScreenElement | undefined {
  const width = screenSize(elements).width;
  return allElements(elements)
    .filter((element) => element.role === "navigationBar")
    .flatMap((bar) => allElements(bar.children))
    .find((element) => element.role === "button" && element.frame[0] < width * LEADING_SHARE);
}

/** A button that only leaves the screen, such as Cancel or Close: the navigation bar's if it has one, else the first. */
export function dismissButton(elements: readonly ScreenElement[]): ScreenElement | undefined {
  const isDismiss = (element: ScreenElement) =>
    element.role === "button" && DISMISS_LABELS.has((element.label ?? "").trim().toLowerCase());
  return barContents(elements).find(isDismiss) ?? allElements(elements).find(isDismiss);
}

export const hasTabBar = (elements: readonly ScreenElement[]) =>
  allElements(elements).some((element) => element.role === "tabBar");

/** Whether the element is a button of a tab bar on screen, which leads to another tab. */
export const isTabButton = (elements: readonly ScreenElement[], element: ScreenElement) =>
  element.role === "button" &&
  (pathTo(elements, element)?.some((around) => around.role === "tabBar") ?? false);

/** Everything inside the navigation and tab bars. */
export const barContents = (elements: readonly ScreenElement[]) =>
  allElements(elements)
    .filter((element) => BAR_ROLES.has(element.role))
    .flatMap((bar) => allElements(bar.children));

/** The handle at the top of a sheet, if one is open. */
export const sheetGrabber = (elements: readonly ScreenElement[]) =>
  allElements(elements).find(isSheetGrabber);

export const isSheetGrabber = (element: ScreenElement) =>
  element.role === "button" && element.label === SHEET_GRABBER;

/** The screen's size, from the app's own element that holds everything else. */
export function screenSize(elements: readonly ScreenElement[]): { width: number; height: number } {
  const [, , width, height] = elements[0]?.frame ?? [0, 0, 0, 0];
  return { width, height };
}

/** `target` and the elements it sits inside, outermost first; undefined when it isn't on screen. */
export function pathTo(
  elements: readonly ScreenElement[],
  target: ScreenElement,
): ScreenElement[] | undefined {
  for (const element of elements) {
    if (element === target) return [element];
    const inside = pathTo(element.children, target);
    if (inside !== undefined) return [element, ...inside];
  }
  return undefined;
}

/** Whether the element is one item of a list: a cell, or an id like `group-row`. */
export const isListItem = (element: ScreenElement) =>
  element.role === "cell" || (element.id?.split(ID_PARTS).some((part) => LIST_ITEM_PARTS.has(part)) ?? false);

/** Every element on screen outside the list items, each before its children. */
export const outsideLists = (elements: readonly ScreenElement[]): ScreenElement[] =>
  elements.flatMap((element) => (isListItem(element) ? [] : [element, ...outsideLists(element.children)]));

/** A short line of words, without numbers, that can name a screen; not a group's label made of its texts. */
export const isReadableText = (element: ScreenElement) =>
  isShortText(element) && !HAS_DIGIT.test(element.label ?? "");

/**
 * A short line of words people can know a screen by, numbers allowed ("Search in over 300 languages"); not a single
 * word in capitals, such as a badge (PRIMARY, NEW) or a code (363ZQM), which marks something on the screen.
 */
export const isNamingText = (element: ScreenElement) =>
  isShortText(element) && !SINGLE_CAPITALS_WORD.test(element.label ?? "");

const isShortText = (element: ScreenElement) =>
  element.role === "text" &&
  element.children.length === 0 &&
  element.label !== undefined &&
  element.label.length <= MAX_NAME_LENGTH &&
  HAS_LETTER.test(element.label);
