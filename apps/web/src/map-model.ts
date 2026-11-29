import { type ConstellationMap, type Link, oneScreenPerView, type Screen } from "@codual/constellation-core";
import { screenAreas } from "./areas.js";
import { launchLink, startScreen } from "./map-facts.js";
import { indexMap, inVisitOrder, type MapIndex } from "./map-index.js";
import { type MapPaths, mapPaths } from "./paths.js";

/** The map with what the page works out from it once: where it starts, the screens' order and areas, the paths. */
export interface MapModel extends MapIndex, MapPaths {
  /** The screen the app shows as it launches, before its first screen, when exploring saw one. */
  launch: { screen: Screen; link: Link } | undefined;
  /** The app's first screen: where the paths start, and what the launch screen leads to. */
  start: Screen | undefined;
  /** Every screen, in the order a visitor meets them from the launch screen or else the first screen. */
  order: Screen[];
  areas: ReadonlyMap<string, string>;
}

/** The map as the page shows it: the screens one code view draws joined as one, with what it works out from them. */
export function mapModel(file: ConstellationMap): MapModel {
  const map = oneScreenPerView(file);
  const index = indexMap(map);
  const link = launchLink(map);
  const launchScreen = link === undefined ? undefined : index.byId.get(link.from);
  const launch =
    link === undefined || launchScreen === undefined ? undefined : { screen: launchScreen, link };
  const start = (link === undefined ? undefined : index.byId.get(link.to)) ?? startScreen(map);
  return {
    ...index,
    launch,
    start,
    order: inVisitOrder(index, launch?.screen ?? start),
    areas: screenAreas(index, start, launch?.screen),
    ...mapPaths(index, start),
  };
}

/** The screen the map begins with: the launch screen, or else the first screen. */
export const firstShown = (model: MapModel) => model.launch?.screen ?? model.start;
