import { groupBy } from "./group-by.js";
import { compareText } from "./map-file.js";
import type { ConstellationMap, Link, Screen, ScreenState, Tappable } from "./schema.js";
import { screenLabel } from "./screen-label.js";

/**
 * The map with the screens one code view draws shown as one screen, each of their states named after the screen it
 * was, so a sheet whose title changes with its mode reads as one screen. Screens drawn by different views, or by no
 * known view, stay apart. Links between the screens joined, which only change the view's state, are dropped.
 */
export function oneScreenPerView(map: ConstellationMap): ConstellationMap {
  const groups = groupBy(map.screens, (screen) =>
    screen.source === undefined || screen.view === undefined ? `screen ${screen.id}` : viewKey(screen),
  );
  const joinedId = new Map<string, string>();
  const screens = [...groups.values()].map((group) => {
    const joined = joinScreens(group);
    for (const screen of group) joinedId.set(screen.id, joined.id);
    return joined;
  });
  return { ...map, screens, links: relinked(map.links, joinedId) };
}

const viewKey = (screen: Screen) => `view ${screen.source?.file}:${screen.source?.line}`;

/**
 * One screen as it is; several as the first seen, keeping its name, with all their states, each named by its screen's
 * label. Its purpose is the first one the agent gave any of them.
 */
function joinScreens(group: readonly Screen[]): Screen {
  const [only, ...others] = group;
  if (only === undefined) throw new Error("A group of screens is never empty.");
  if (others.length === 0) return only;
  const ordered = [...group].sort((a, b) => firstSeen(a) - firstSeen(b) || compareText(a.id, b.id));
  const [first = only] = ordered;
  const purpose = ordered.find((screen) => screen.purpose !== undefined)?.purpose;
  return {
    ...first,
    ...(purpose === undefined ? {} : { purpose }),
    states: ordered.flatMap((screen, index) =>
      screen.states.map((state) => namedState(state, screenLabel(screen), index)),
    ),
    tappables: uniqueByKey(ordered.flatMap((screen) => screen.tappables)),
  };
}

/** The first screen's default state stays the default; the others' become states of it. */
function namedState(state: ScreenState, screenName: string, index: number): ScreenState {
  const kind = state.kind === "default" && index > 0 ? "other" : state.kind;
  return { ...state, kind, key: state.key === "" ? screenName : `${screenName}; ${state.key}` };
}

const firstSeen = (screen: Screen) => Math.min(...screen.states.map((state) => Date.parse(state.seenAt)));

/** How much is left to do on an element, most first, so one the screens share stays untried until all tried it. */
const LEFT_TO_DO: Readonly<Record<Tappable["state"], number>> = { untried: 2, "skipped-risky": 1, tried: 0 };

function uniqueByKey(tappables: readonly Tappable[]): Tappable[] {
  const byKey = new Map<string, Tappable>();
  for (const tappable of tappables) {
    const kept = byKey.get(tappable.key);
    if (kept === undefined || LEFT_TO_DO[tappable.state] > LEFT_TO_DO[kept.state])
      byKey.set(tappable.key, tappable);
  }
  return [...byKey.values()];
}

/** The links between the joined screens; of two that become the same, the one the code check found is kept. */
function relinked(links: readonly Link[], joinedId: ReadonlyMap<string, string>): Link[] {
  const byKey = new Map<string, Link>();
  for (const link of links) {
    const from = joinedId.get(link.from) ?? link.from;
    const to = joinedId.get(link.to) ?? link.to;
    if (from === to) continue;
    const key = JSON.stringify([from, to, link.trigger]);
    const kept = byKey.get(key);
    if (kept === undefined || (kept.source === undefined && link.source !== undefined))
      byKey.set(key, { ...link, from, to });
  }
  return [...byKey.values()];
}
