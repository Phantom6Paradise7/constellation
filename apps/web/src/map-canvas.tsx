import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  type NodeChange,
  Panel,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { type MapGraph, mapGraph, type ScreenNode } from "./graph.js";
import {
  gridPlacement,
  type PlacedGraph,
  type Placement,
  placedGraph,
  placeShape,
  shapeOf,
} from "./layout.js";
import { startLayoutEngine } from "./layout-engine.js";
import { LinkArrow } from "./link-arrow.js";
import { MapMessage } from "./map-message.js";
import type { MapModel } from "./map-model.js";
import { ScreenThumb } from "./screen-thumb.js";
import { useKept } from "./use-kept.js";

const NODE_TYPES = { screen: ScreenThumb };
const EDGE_TYPES = { link: LinkArrow };
const EDGE_OPTIONS = { markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12 } };
const MIN_ZOOM = 0.05;
const PAN_MS = 300;
const FIT_OPTIONS = { padding: 0.1 };
const MINIMAP_SIZE = { width: 160, height: 110 };
// Long enough for a few hundred screens; past it the map is shown on a plain grid instead.
const LAYOUT_TIMEOUT_MS = 15_000;

/** The layout so far: none yet, or a placement, which is a plain grid when the full layout failed or took too long. */
type Layout = { kind: "placing" } | { kind: "placed"; placement: Placement; isGrid: boolean };

/** The screens and arrows to pick out, by id; the rest of the map fades. */
export interface Highlight {
  screens: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

interface MapCanvasProps {
  model: MapModel;
  highlight: Highlight | undefined;
  selectedId: string | undefined;
  onSelect: (screenId: string | undefined) => void;
}

/** The map as a tree of screens and arrows from the start screen down. */
export function MapCanvas({ model, highlight, selectedId, onSelect }: MapCanvasProps) {
  const mapped = useMemo(() => mapGraph(model), [model]);
  const layout = useLayout(mapped);
  const graph = useMemo(
    () =>
      layout.kind === "placed"
        ? pickOut(placedGraph(mapped, layout.placement), highlight, selectedId)
        : undefined,
    [mapped, layout, highlight, selectedId],
  );
  if (layout.kind === "placing" || graph === undefined) return <MapMessage title="Laying out the map…" />;
  return (
    <ReactFlow
      aria-label="Map of the app's screens"
      nodes={graph.nodes}
      edges={graph.edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      defaultEdgeOptions={EDGE_OPTIONS}
      defaultMarkerColor="var(--edge)"
      onNodesChange={(changes) => onSelect(selectionAfter(selectedId, changes))}
      onPaneClick={() => onSelect(undefined)}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesFocusable={false}
      deleteKeyCode={null}
      panOnScroll
      zoomOnScroll={false}
      minZoom={MIN_ZOOM}
      colorMode="system"
      proOptions={{ hideAttribution: true }}
      fitView
      fitViewOptions={FIT_OPTIONS}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
      <Controls position="top-left" orientation="horizontal" showInteractive={false} />
      <MiniMap pannable zoomable ariaLabel="Overview of the map" style={MINIMAP_SIZE} />
      <FollowFocus highlight={highlight} screenId={selectedId} />
      {model.map.code && <CodeLegend />}
      {layout.isGrid && (
        <Panel
          position="top-center"
          className="rounded-md border border-border bg-background px-2.5 py-1 text-xs"
        >
          The full layout took too long, so the screens are shown on a grid.
        </Panel>
      )}
    </ReactFlow>
  );
}

/** What each arrow's line means, once the map has been checked against the code. */
function CodeLegend() {
  return (
    <Panel
      position="bottom-left"
      className="flex gap-4 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground"
    >
      <LegendItem label="In code" />
      <LegendItem label="Not found in code" dashes="4 3" />
      <LegendItem label="Can't be checked" dashes="1 3" />
    </Panel>
  );
}

function LegendItem({ label, dashes }: { label: string; dashes?: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="20" height="2" aria-hidden="true">
        <line x1="0" y1="1" x2="20" y2="1" stroke="var(--edge)" strokeWidth="1.5" strokeDasharray={dashes} />
      </svg>
      {label}
    </span>
  );
}

/**
 * Lays the map out again only when its shape changes, so a live update that adds a state or a screenshot keeps the
 * screens where they are. Until a new layout is ready, the canvas keeps showing the last one.
 */
function useLayout(graph: MapGraph): Layout {
  const next = shapeOf(graph);
  const shape = useKept(next, next.key);
  const [layout, setLayout] = useState<Layout>({ kind: "placing" });
  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("The layout took too long.")), LAYOUT_TIMEOUT_MS);
    });
    const engine = startLayoutEngine();
    const stop = () => {
      clearTimeout(timer);
      engine.terminateWorker();
    };
    Promise.race([placeShape(shape, engine), tooLong])
      .then(
        (placement) => isCurrent && setLayout({ kind: "placed", placement, isGrid: false }),
        () => isCurrent && setLayout({ kind: "placed", placement: gridPlacement(shape), isGrid: true }),
      )
      .finally(stop);
    return () => {
      isCurrent = false;
      stop();
    };
  }, [shape]);
  return layout;
}

/** The graph with the selected screen marked, and, when something is picked out, everything else faded. */
function pickOut(
  graph: PlacedGraph,
  highlight: Highlight | undefined,
  selectedId: string | undefined,
): PlacedGraph {
  const classOf = (isPicked: boolean | undefined) => {
    if (isPicked === undefined) return "";
    return isPicked ? "is-on-path" : "is-faded";
  };
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      selected: node.id === selectedId,
      className: classOf(highlight?.screens.has(node.id)),
    })),
    edges: graph.edges.map((edge) => ({ ...edge, className: classOf(highlight?.edges.has(edge.id)) })),
  };
}

/** The screen selected after the canvas's own clicks and keys: Enter selects a screen, Escape lets it go. */
function selectionAfter(current: string | undefined, changes: readonly NodeChange<ScreenNode>[]) {
  let next = current;
  for (const change of changes) {
    if (change.type !== "select") continue;
    if (change.selected) next = change.id;
    else if (change.id === next) next = undefined;
  }
  return next;
}

/** Fits what is picked out, or the whole map, into view, and brings a selected screen to the middle. */
function FollowFocus({
  highlight,
  screenId,
}: {
  highlight: Highlight | undefined;
  screenId: string | undefined;
}) {
  const flow = useReactFlow<ScreenNode>();
  useEffect(() => {
    const nodes = highlight && [...highlight.screens].map((id) => ({ id }));
    flow.fitView({ ...FIT_OPTIONS, duration: PAN_MS, ...(nodes && { nodes }) });
  }, [highlight, flow]);
  useEffect(() => {
    const node = screenId === undefined ? undefined : flow.getNode(screenId);
    if (node === undefined) return;
    const x = node.position.x + (node.width ?? 0) / 2;
    const y = node.position.y + (node.height ?? 0) / 2;
    flow.setCenter(x, y, { zoom: Math.max(flow.getZoom(), 1), duration: PAN_MS });
  }, [screenId, flow]);
  return null;
}
