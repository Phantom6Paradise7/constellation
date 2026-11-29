import type { Link, Screen } from "@codual/constellation-core";
import type { Edge, Node } from "@xyflow/react";
import { groupBy } from "./group-by.js";
import { overlays, screenStates } from "./map-facts.js";
import type { MapModel } from "./map-model.js";
import { counted } from "./words.js";

type ScreenNodeData = { screen: Screen };
export type ScreenNode = Node<ScreenNodeData, "screen">;

/** Every link from one screen to another, drawn as one arrow. */
export type LinkEdgeData = { label: string };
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
      ariaLabel: screenLabel(screen, roleOf(screen)),
      ariaRole: "button",
      data: { screen },
    })),
    edges: [...groupBy(map.links, edgeId)].map(([id, links]) => linkEdge(id, links, byId)),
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
export function screenLabel(screen: Screen, role: string | undefined): string {
  return [screen.name, screenSummary(screen), role].filter(Boolean).join(", ");
}

function linkEdge(id: string, links: readonly Link[], byId: MapModel["byId"]): LinkEdge {
  const [first] = links;
  if (first === undefined) throw new Error("An edge needs a link.");
  const label = links.map((link) => link.trigger).join(" or ");
  return {
    id,
    type: "link",
    source: first.from,
    target: first.to,
    ariaLabel: `${label}: ${byId.get(first.from)?.name} to ${byId.get(first.to)?.name}`,
    data: { label },
  };
}
