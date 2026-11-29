import type { Screen, ScreenState, StateKind, Tappable } from "@codual/constellation-core";
import { allElements, type ScreenElement } from "@codual/constellation-runner";
import { isListItem, isReadableText, outsideLists } from "./elements.js";
import { markTried, withNewTappables } from "./tappables.js";

/**
 * A screen keeps at most this many states besides its overlays, so one whose content never settles (a game) can't
 * fill the map. Overlays are always kept, since what they offer is tracked on them.
 */
export const MAX_STATES = 6;

/** What a look at a screen shows that can set one state apart from another. */
export interface Content {
  /** Whether any list on screen has items, and the app's status lines (texts it gave an id, outside any list). */
  key: string;
  hasItems: boolean;
}

export function readContent(elements: readonly ScreenElement[]): Content {
  const hasItems = allElements(elements).some(isListItem);
  const statuses = outsideLists(elements)
    .filter((element) => element.id !== undefined && isReadableText(element))
    .map((element) => `status ${JSON.stringify(element.label)}`);
  return { key: [...(hasItems ? ["list items"] : []), ...statuses].join("; "), hasItems };
}

/**
 * The kind of a screen's new state: its first is the default; one without list items is empty once the screen has
 * shown some; any other is just other.
 */
export function stateKind(
  { hasItems }: Content,
  screen: { isFirstState: boolean; hasShownItems: boolean },
): StateKind {
  if (screen.isFirstState) return "default";
  return !hasItems && screen.hasShownItems ? "empty" : "other";
}

/** Whether a state of this kind and key would be new and has room, so it is worth a screenshot. */
export const needsState = (
  states: readonly ScreenState[],
  { kind, key }: Pick<ScreenState, "kind" | "key">,
) => hasRoom(states, kind) && !states.some((state) => state.key === key);

/** The states with `seen` added, unless one has its key or its picture already, or there's no room for it. */
export function withState(states: readonly ScreenState[], seen: ScreenState): ScreenState[] {
  const isKnown = states.some((state) => state.key === seen.key || state.image === seen.image);
  return isKnown || !hasRoom(states, seen.kind) ? [...states] : [...states, seen];
}

const hasRoom = (states: readonly ScreenState[], kind: ScreenState["kind"]) =>
  kind === "overlay" || states.filter((state) => state.kind !== "overlay").length < MAX_STATES;

/** Everything that can be tried on a screen: its own elements, then its overlays'. */
export const everyTappable = (screen: Screen): Tappable[] => [
  ...screen.tappables,
  ...screen.states.flatMap((state) => state.tappables ?? []),
];

/** What the overlay with this key offers. */
export const overlayTappables = (states: readonly ScreenState[], key: string): Tappable[] =>
  states.find((state) => state.key === key)?.tappables ?? [];

/** The states with the overlay's tappables brought up to date with what it shows now. */
export const withOverlayTappables = (
  states: readonly ScreenState[],
  key: string,
  elements: readonly ScreenElement[],
): ScreenState[] =>
  states.map((state) =>
    state.key === key ? { ...state, tappables: withNewTappables(state.tappables ?? [], elements) } : state,
  );

/** The states with `tappable` marked tried on the overlay with this key. */
export const markTriedOnOverlay = (
  states: readonly ScreenState[],
  key: string,
  tappable: string,
): ScreenState[] =>
  states.map((state) =>
    state.key === key ? { ...state, tappables: markTried(state.tappables ?? [], tappable) } : state,
  );
