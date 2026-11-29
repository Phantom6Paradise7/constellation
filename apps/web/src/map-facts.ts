import type { ConstellationMap, Link, Screen, ScreenState, Tappable } from "@codual/constellation-core";
import { counted, joinDetails } from "./words.js";

/** The screen the app opened on: the one seen first. Undefined for a map with no screens. */
export function startScreen(map: ConstellationMap): Screen | undefined {
  let start: { screen: Screen; seenAt: number } | undefined;
  for (const screen of map.screens) {
    const seenAt = Math.min(...screen.states.map(seenTime));
    if (start === undefined || seenAt < start.seenAt) start = { screen, seenAt };
  }
  return start?.screen;
}

/** The link the app follows by itself from its launch screen to its first screen; undefined when none was seen. */
export const launchLink = (map: ConstellationMap): Link | undefined =>
  map.links.find((link) => link.kind === "auto");

/** When the map last grew: the newest time any state was seen. Undefined for a map with no screens. */
export function exploredAt(map: ConstellationMap): Date | undefined {
  const times = map.screens.flatMap((screen) => screen.states.map(seenTime));
  return times.length === 0 ? undefined : new Date(times.reduce((latest, time) => Math.max(latest, time)));
}

/** The screen's states shown as the screen itself, with the default first; overlays are apart. */
export const screenStates = (screen: Screen): ScreenState[] =>
  screen.states
    .filter((state) => state.kind !== "overlay")
    .sort((a, b) => Number(b.kind === "default") - Number(a.kind === "default"));

export const overlays = (screen: Screen): ScreenState[] =>
  screen.states.filter((state) => state.kind === "overlay");

/** The state the map draws a screen with: its default state, or its first. */
export function coverState(screen: Screen): ScreenState {
  const state = screenStates(screen)[0] ?? screen.states[0];
  if (state === undefined) throw new Error(`Screen ${screen.name} has no states.`);
  return state;
}

export const linksInto = (map: ConstellationMap, screenId: string): Link[] =>
  map.links.filter((link) => link.to === screenId);

export const linksOutOf = (map: ConstellationMap, screenId: string): Link[] =>
  map.links.filter((link) => link.from === screenId);

/** A screen's area and how many elements it has: "Tables · 6 elements". */
export const screenDetail = (screen: Screen, area: string | undefined) =>
  joinDetails([area, counted(elements(screen).length, "element")]);

/** Every element exploring recorded on the screen and its overlays. */
export const elements = (screen: Screen): Tappable[] => [
  ...screen.tappables,
  ...overlays(screen).flatMap((state) => state.tappables ?? []),
];

export interface UntriedElement {
  /** Unique on the screen: the same element can sit on the screen and on one of its overlays. */
  id: string;
  name: string;
  reason: string;
}

const REASONS: Readonly<Record<Exclude<Tappable["state"], "tried">, string>> = {
  untried: "Not tried yet",
  "skipped-risky": "Skipped: tapping it could do harm",
};

/** What exploring hasn't tapped on the screen or its overlays, and why. */
export function untriedElements(screen: Screen): UntriedElement[] {
  const places = [
    { place: "screen", tappables: screen.tappables },
    ...overlays(screen).map((state) => ({ place: `overlay ${state.key}`, tappables: state.tappables ?? [] })),
  ];
  return places.flatMap(({ place, tappables }) =>
    tappables.flatMap((tappable) =>
      tappable.state === "tried"
        ? []
        : [{ id: `${place} ${tappable.key}`, name: tappable.name, reason: REASONS[tappable.state] }],
    ),
  );
}

const seenTime = (state: ScreenState) => Date.parse(state.seenAt);
