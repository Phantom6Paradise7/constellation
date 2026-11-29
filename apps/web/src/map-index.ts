import type { ConstellationMap, Link, Screen } from "@codual/constellation-core";
import { groupBy } from "@codual/constellation-core";

/** The map with its screens by id and its links by where they start, worked out once. */
export interface MapIndex {
  map: ConstellationMap;
  byId: ReadonlyMap<string, Screen>;
  linksFrom: ReadonlyMap<string, Link[]>;
}

export function indexMap(map: ConstellationMap): MapIndex {
  return {
    map,
    byId: new Map(map.screens.map((screen) => [screen.id, screen])),
    linksFrom: groupBy(map.links, (link) => link.from),
  };
}

/**
 * The screens in the order a visitor meets them from `first`, nearest first, so the keyboard, the layout and the
 * gallery all begin there; screens no link reaches come last.
 */
export function inVisitOrder({ map, byId, linksFrom }: MapIndex, first: Screen | undefined): Screen[] {
  const order = new Set<Screen>();
  const queue = first === undefined ? [] : [first];
  for (const screen of queue) {
    if (order.has(screen)) continue;
    order.add(screen);
    for (const link of linksFrom.get(screen.id) ?? []) {
      const target = byId.get(link.to);
      if (target !== undefined && !order.has(target)) queue.push(target);
    }
  }
  for (const screen of map.screens) order.add(screen);
  return [...order];
}
