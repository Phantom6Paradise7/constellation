import {
  groupBy,
  type Link,
  type LinkInCode,
  linkInCode,
  type Screen,
  screenLabel,
} from "@codual/constellation-core";
import type { Edge, Node } from "@xyflow/react";
import { LINK_IN_CODE_WORDS, labelOf, overlays, screenStates } from "./map-facts.js";
import type { MapModel } from "./map-model.js";
import { counted } from "./words.js";

type ScreenNodeData = { screen: Screen };
export type ScreenNode = Node<ScreenNodeData, "screen">;

/**
 * Every link from one screen to another, drawn as one arrow; `inCode` is what the code check says of it, once the map
 * has been checked against the code.
 */
export type LinkEdgeData = { label: string; inCode: LinkInCode | undefined };
export type LinkEdge = Edge<LinkEdgeData, "link"> & { data: LinkEdgeData };

export interface MapGraph {
  nodes: ScreenNode[];
  edges: LinkEdge[];
}

/** The arrow a link is drawn on: one per pair of screens. */
export const edgeId = (link: Link) => JSON.stringify([link.from, link.to]);

/** The map as canvas nodes and edges, not yet placed, the nodes in the order a visitor meets them. */
export function mapGraph({ map, byId, order, start, launch }: MapModel): MapGraph {
  const roleOf = (screen: Screen) => {
    if (screen === launch?.screen) return "launch screen";
    return screen === start ? "start screen" : undefined;
  };
  return {
    nodes: order.map((screen) => ({
      id: screen.id,
      type: "screen",
      position: { x: 0, y: 0 },
      ariaLabel: screenReaderLabel(screen, roleOf(screen)),
      ariaRole: "button",
      data: { screen },
    })),
    edges: [...groupBy(map.links, edgeId)].map(([id, links]) =>
      linkEdge(id, links, byId, map.code !== undefined),
    ),
  };
}

/** What a screen holds besides its main look, such as "4 states, 1 overlay"; empty when nothing. */
function screenSummary(screen: Screen): string {
  const parts: string[] = [];
  const stateCount = screenStates(screen).length;
  const overlayCount = overlays(screen).length;
  if (stateCount > 1) parts.push(counted(stateCount, "state"));
  if (overlayCount > 0) parts.push(counted(overlayCount, "overlay"));
  return parts.join(", ");
}

/** What a screen reader says for a screen on the map; `role` is "start screen" or "launch screen", if either. */
export function screenReaderLabel(screen: Screen, role: string | undefined): string {
  return [screenLabel(screen), screenSummary(screen), role].filter(Boolean).join(", ");
}

function linkEdge(id: string, links: readonly Link[], byId: MapModel["byId"], isChecked: boolean): LinkEdge {
  const [first] = links;
  if (first === undefined) throw new Error("An edge needs a link.");
  const inCode = isChecked ? edgeInCode(links.map((link) => linkInCode(link, byId))) : undefined;
  const triggers = links.map((link) => link.trigger).join(" or ");
  const label = inCode === undefined ? triggers : `${triggers} · ${LINK_IN_CODE_WORDS[inCode]}`;
  return {
    id,
    type: "link",
    source: first.from,
    target: first.to,
    ariaLabel: `${label}: ${labelOf(byId.get(first.from))} to ${labelOf(byId.get(first.to))}`,
    data: { label, inCode },
  };
}

/** An arrow is in code when any of its links is, and can't be checked only when none of them can. */
function edgeInCode(states: readonly LinkInCode[]): LinkInCode {
  if (states.includes("found")) return "found";
  return states.includes("not found") ? "not found" : "not checkable";
}
