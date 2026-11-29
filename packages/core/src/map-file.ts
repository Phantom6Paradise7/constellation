import {
  type CodeCoverage,
  type ConstellationMap,
  type Link,
  mapSchema,
  type Screen,
  type ScreenState,
  type Source,
  type Tappable,
} from "./schema.js";

/** The folder in an app's project that holds its map and the map's images. */
export const MAP_FOLDER = ".constellation";
/** The map file's name inside that folder. */
export const MAP_FILE = "constellation.map.json";

const INDENT = 2;

/** Reads a map file's text; throws if it isn't JSON or isn't a valid map. */
export function parseMap(text: string): ConstellationMap {
  return mapSchema.parse(JSON.parse(text));
}

/**
 * Writes a map as file text, the same bytes for the same map whatever order its keys, screens, states, tappables, links
 * and unreached views came in, so the file diffs cleanly in git. Throws if the map isn't valid.
 */
export function serializeMap(map: ConstellationMap): string {
  const valid = mapSchema.parse(map);
  const sorted: ConstellationMap = {
    ...valid,
    screens: valid.screens.map(withSortedLists).sort(compareScreens),
    links: [...valid.links].sort(compareLinks),
    ...(valid.code && { code: withSortedViews(valid.code) }),
  };
  return `${JSON.stringify(sorted, withSortedKeys, INDENT)}\n`;
}

const withSortedLists = (screen: Screen): Screen => ({
  ...screen,
  states: screen.states.map(withSortedTappables).sort(compareStates),
  tappables: [...screen.tappables].sort(compareTappables),
});

const withSortedTappables = (state: ScreenState): ScreenState =>
  state.tappables === undefined
    ? state
    : { ...state, tappables: [...state.tappables].sort(compareTappables) };

const withSortedViews = (code: CodeCoverage): CodeCoverage => ({
  ...code,
  unreached: code.unreached
    .map((view) => ({ ...view, openedFrom: [...view.openedFrom].sort(compareCodeViews) }))
    .sort(compareCodeViews),
});

const compareCodeViews = (a: { view: string; source: Source }, b: { view: string; source: Source }) =>
  compareText(a.source.file, b.source.file) || a.source.line - b.source.line || compareText(a.view, b.view);

const compareScreens = (a: Screen, b: Screen) => compareText(a.id, b.id);

const compareLinks = (a: Link, b: Link) =>
  compareText(a.from, b.from) || compareText(a.to, b.to) || compareText(a.trigger, b.trigger);

const compareStates = (a: ScreenState, b: ScreenState) =>
  compareText(a.kind, b.kind) ||
  compareText(a.key, b.key) ||
  compareText(a.image, b.image) ||
  compareText(a.seenAt, b.seenAt);

const compareTappables = (a: Tappable, b: Tappable) => compareText(a.key, b.key);

/** By UTF-16 code unit rather than locale, so every machine sorts the same way. */
export function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function withSortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => compareText(a, b)));
}
