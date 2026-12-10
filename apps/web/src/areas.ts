import type { Screen } from "@codual/constellation-core";
import { labelOf } from "./map-facts.js";
import type { MapIndex } from "./map-index.js";

export const HOME_AREA = "Home";
export const LAUNCH_AREA = "Launch";

/**
 * Each screen's area: the name of the screen right under the start screen that the shortest way to it passes
 * through, not counting links back. The start screen's area is Home, the launch screen's Launch; a screen neither
 * leads to has none.
 */
export function screenAreas(
  { byId, linksFrom }: MapIndex,
  start: Screen | undefined,
  launch: Screen | undefined,
): ReadonlyMap<string, string> {
  const areas = new Map<string, string>();
  if (launch !== undefined) areas.set(launch.id, LAUNCH_AREA);
  if (start === undefined) return areas;
  areas.set(start.id, HOME_AREA);
  const forward = (id: string) => (linksFrom.get(id) ?? []).filter((link) => link.kind !== "back");
  const queue: string[] = [];
  const reach = (id: string, area: string) => {
    if (areas.has(id)) return;
    areas.set(id, area);
    queue.push(id);
  };
  for (const link of forward(start.id)) reach(link.to, labelOf(byId.get(link.to)) ?? link.to);
  for (const id of queue) {
    const area = areas.get(id) ?? HOME_AREA;
    for (const link of forward(id)) reach(link.to, area);
  }
  return areas;
}
