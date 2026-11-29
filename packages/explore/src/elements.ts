import { allElements, type ScreenElement } from "@codual/constellation-runner";

/** A back button sits in the leading part of the navigation bar. */
const LEADING_SHARE = 1 / 3;
/** The system's typing bar (predictions, dictation) sits this far above the keyboard, outside its element. */
const INPUT_BAR_HEIGHT = 50;
/** Elements the system adds over the app, by their fixed ids: the area around a part-height sheet. */
const SYSTEM_IDS: ReadonlySet<string> = new Set(["PopoverDismissRegion"]);
/** The handle the system draws at the top of a sheet; dragging it down dismisses the sheet. */
const SHEET_GRABBER = "Sheet Grabber";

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

/** A password field means the screen asks to sign in. */
export const asksToSignIn = (elements: readonly ScreenElement[]) =>
  allElements(elements).some((element) => element.role === "secureTextField");

/** The navigation bar's leading button, which goes back on a pushed screen. */
export function backButton(elements: readonly ScreenElement[]): ScreenElement | undefined {
  const width = screenSize(elements).width;
  return allElements(elements)
    .filter((element) => element.role === "navigationBar")
    .flatMap((bar) => allElements(bar.children))
    .find((element) => element.role === "button" && element.frame[0] < width * LEADING_SHARE);
}

/** The handle at the top of a sheet, if one is open. */
export const sheetGrabber = (elements: readonly ScreenElement[]) =>
  allElements(elements).find((element) => element.role === "button" && element.label === SHEET_GRABBER);

/** The screen's size, from the app's own element that holds everything else. */
export function screenSize(elements: readonly ScreenElement[]): { width: number; height: number } {
  const [, , width, height] = elements[0]?.frame ?? [0, 0, 0, 0];
  return { width, height };
}
