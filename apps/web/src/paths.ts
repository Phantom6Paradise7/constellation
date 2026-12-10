import { type Link, type Screen, screenLabel } from "@codual/constellation-core";
import { labelOf } from "./map-facts.js";
import type { MapIndex } from "./map-index.js";
import { counted, joinDetails, listOf } from "./words.js";

export const MAX_PATHS = 20;

/** A way through the app: its screens in order, and the links between them (one fewer). */
export interface MapPath {
  /** The same for the same way through, whatever else the map gains. */
  id: string;
  /** `01`, `02`… in the order the paths are listed. */
  number: string;
  screens: Screen[];
  links: Link[];
}

export interface MapPaths {
  /** The shortest first, at most MAX_PATHS. */
  paths: MapPath[];
  /** How many there are in all, more than listed when capped. */
  total: number;
}

/**
 * The main ways through the app: from the start screen, the shortest way to each screen where the app leads nowhere
 * further: its links go only back toward the start, or it's a sheet (a screen every link into is a sheet, so one
 * reached any other way too leads on). One walk out from the start finds them all, nearest first; links back, and
 * back to the start screen, aren't followed, so cycles end a path. Only the first MAX_PATHS are traced back; the rest
 * are only counted.
 */
export function mapPaths({ map, byId, linksFrom }: MapIndex, start: Screen | undefined): MapPaths {
  if (start === undefined) return { paths: [], total: 0 };
  const sheets = sheetScreens(map.links);
  const arrivedBy = new Map<string, Link>();
  const depth = new Map([[start.id, 0]]);
  const queue = [start.id];
  const paths: MapPath[] = [];
  let total = 0;
  for (const id of queue) {
    const here = depth.get(id) ?? 0;
    let leadsFurther = false;
    for (const link of sheets.has(id) ? [] : (linksFrom.get(id) ?? [])) {
      if (link.kind === "back" || link.to === start.id) continue;
      if (!depth.has(link.to)) {
        depth.set(link.to, here + 1);
        arrivedBy.set(link.to, link);
        queue.push(link.to);
      }
      if ((depth.get(link.to) ?? 0) > here) leadsFurther = true;
    }
    const end = arrivedBy.get(id);
    if (end === undefined || leadsFurther) continue;
    total += 1;
    if (paths.length < MAX_PATHS) paths.push(pathTo(end, arrivedBy, start, byId, paths.length));
  }
  return { paths, total };
}

/** The screens that only sheets lead to. */
function sheetScreens(links: readonly Link[]): ReadonlySet<string> {
  const sheets = new Set<string>();
  const notSheets = new Set<string>();
  for (const link of links) {
    if (link.kind === "sheet") sheets.add(link.to);
    else notSheets.add(link.to);
  }
  return new Set([...sheets].filter((id) => !notSheets.has(id)));
}

function pathTo(
  end: Link,
  arrivedBy: ReadonlyMap<string, Link>,
  start: Screen,
  byId: MapIndex["byId"],
  index: number,
): MapPath {
  const links = wayTo(end, arrivedBy);
  const screens = [start, ...links.flatMap((link) => byId.get(link.to) ?? [])];
  return {
    id: screens.map((screen) => screen.id).join(">"),
    number: String(index + 1).padStart(2, "0"),
    screens,
    links,
  };
}

function wayTo(end: Link, arrivedBy: ReadonlyMap<string, Link>): Link[] {
  const links: Link[] = [];
  for (let link: Link | undefined = end; link !== undefined; link = arrivedBy.get(link.from))
    links.push(link);
  return links.reverse();
}

export const pathTitle = (path: MapPath) => `${labelOf(path.screens[0])} to ${labelOf(path.screens.at(-1))}`;

/**
 * How long the path is and the screen under the start it goes through, which tells apart two paths with the same
 * ends: "3 screens · Join a table".
 */
export function pathDetail(path: MapPath): string {
  const via = path.screens.length > 2 ? labelOf(path.screens[1]) : undefined;
  return joinDetails([counted(path.screens.length, "screen"), via]);
}

/** One sentence on what the path passes through. */
export function pathSummary(path: MapPath): string {
  const between = path.screens.slice(1, -1).map(screenLabel);
  return between.length === 0
    ? "One step, with no screens in between."
    : `Passes through ${listOf(between)}.`;
}
