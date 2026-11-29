import type { XYPosition } from "@xyflow/react";
import type { ELK, ElkExtendedEdge } from "elkjs/lib/elk-api.js";
import type { LinkEdge, LinkEdgeData, MapGraph, ScreenNode } from "./graph.js";
import { PHONE_ASPECT_RATIO } from "./phone.js";

const THUMB_WIDTH = 72;
const THUMB_HEIGHT = Math.round(THUMB_WIDTH / PHONE_ASPECT_RATIO);
// Room for two lines of the name under the picture.
const CAPTION_HEIGHT = 32;
const NODE_HEIGHT = THUMB_HEIGHT + CAPTION_HEIGHT;
const GRID_GAP = 48;

const LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "DOWN",
  "elk.edgeRouting": "ORTHOGONAL",
  // Keeps the node order given, so the start screen comes first and links back to it bend back up.
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.cycleBreaking.strategy": "MODEL_ORDER",
  // One layered graph, so a screen nothing links to sits in the top row rather than packed beside the tree.
  "elk.separateConnectedComponents": "false",
  "elk.layered.spacing.nodeNodeBetweenLayers": "56",
  "elk.spacing.nodeNode": "28",
  "elk.layered.spacing.edgeNodeBetweenLayers": "16",
};

/** All the layout depends on: the screens in order and the arrows between them, nothing the screens show. */
export interface MapShape {
  key: string;
  nodes: string[];
  edges: { id: string; source: string; target: string }[];
}

/** Where each screen sits and the route of each arrow, for one shape of the map. */
export interface Placement {
  key: string;
  positions: ReadonlyMap<string, XYPosition>;
  routes: ReadonlyMap<string, XYPosition[]>;
}

export type PlacedEdge = LinkEdge & { data: LinkEdgeData & { points: XYPosition[] } };

export interface PlacedGraph {
  nodes: ScreenNode[];
  edges: PlacedEdge[];
}

export function shapeOf(graph: MapGraph): MapShape {
  const nodes = graph.nodes.map((node) => node.id);
  const edges = graph.edges.map(({ id, source, target }) => ({ id, source, target }));
  return { key: JSON.stringify([nodes, edges]), nodes, edges };
}

/** Places the screens as a tree from the start screen at the top, and routes each arrow around them. */
export async function placeShape(shape: MapShape, elk: Pick<ELK, "layout">): Promise<Placement> {
  const placed = await elk.layout({
    id: "map",
    layoutOptions: LAYOUT_OPTIONS,
    children: shape.nodes.map((id) => ({ id, width: THUMB_WIDTH, height: NODE_HEIGHT })),
    edges: shape.edges.map(({ id, source, target }) => ({ id, sources: [source], targets: [target] })),
  });
  return {
    key: shape.key,
    positions: new Map((placed.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }])),
    routes: new Map((placed.edges ?? []).flatMap((edge) => routeOf(edge))),
  };
}

/** A plain grid in the screens' order with straight arrows: the fallback when the full layout can't be had. */
export function gridPlacement(shape: MapShape): Placement {
  const columns = Math.max(1, Math.ceil(Math.sqrt(shape.nodes.length)));
  const positions = new Map(
    shape.nodes.map((id, index) => [
      id,
      {
        x: (index % columns) * (THUMB_WIDTH + GRID_GAP),
        y: Math.floor(index / columns) * (NODE_HEIGHT + GRID_GAP),
      },
    ]),
  );
  const centerOf = (id: string) => {
    const { x, y } = positions.get(id) ?? { x: 0, y: 0 };
    return { x: x + THUMB_WIDTH / 2, y: y + NODE_HEIGHT / 2 };
  };
  return {
    key: shape.key,
    positions,
    routes: new Map(shape.edges.map(({ id, source, target }) => [id, [centerOf(source), centerOf(target)]])),
  };
}

/**
 * The graph's screens and arrows where the placement put them. Ones it hasn't placed yet (the map grew while a new
 * layout runs) are left out until it has, so the canvas keeps showing what it knows.
 */
export function placedGraph(graph: MapGraph, placement: Placement): PlacedGraph {
  return {
    nodes: graph.nodes.flatMap((node) => {
      const position = placement.positions.get(node.id);
      return position === undefined ? [] : [{ ...node, position, width: THUMB_WIDTH, height: NODE_HEIGHT }];
    }),
    edges: graph.edges.flatMap((edge) => {
      const points = placement.routes.get(edge.id);
      return points === undefined ? [] : [{ ...edge, data: { ...edge.data, points } }];
    }),
  };
}

function routeOf(edge: ElkExtendedEdge): [string, XYPosition[]][] {
  const section = edge.sections?.[0];
  if (section === undefined) return [];
  const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
  return [[edge.id, points.map(({ x, y }) => ({ x, y }))]];
}
