import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, it } from "vitest";
import { mapGraph } from "../src/graph.js";
import { gridPlacement, placedGraph, placeShape, shapeOf } from "../src/layout.js";
import { mapModel } from "../src/map-model.js";
import { sampleMap } from "./helpers/maps.js";

const graph = () => mapGraph(mapModel(sampleMap()));
const placed = async () => placedGraph(graph(), await placeShape(shapeOf(graph()), new ELK()));

describe("placeShape", () => {
  it("puts the start screen at the top and each screen below the one that leads to it", async () => {
    const y = new Map((await placed()).nodes.map((node) => [node.id, node.position.y]));
    expect(Math.min(...y.values())).toBe(y.get("home"));
    expect(y.get("list")).toBeGreaterThan(y.get("home")!);
    expect(y.get("detail")).toBeGreaterThan(y.get("list")!);
  });

  it("routes every arrow", async () => {
    const { edges } = await placed();
    expect(edges).toHaveLength(graph().edges.length);
    for (const edge of edges) expect(edge.data.points.length).toBeGreaterThanOrEqual(2);
  });
});

describe("shapeOf", () => {
  it("is the same for a map that changed only in what its screens show", () => {
    const changed = sampleMap();
    changed.screens[0]!.states[0]!.image = `images/${"f".repeat(64)}.webp`;
    expect(shapeOf(mapGraph(mapModel(changed))).key).toBe(shapeOf(graph()).key);
  });
});

describe("gridPlacement and placedGraph", () => {
  it("places every screen on a grid with a straight arrow for each link", () => {
    const { nodes, edges } = placedGraph(graph(), gridPlacement(shapeOf(graph())));
    expect(new Set(nodes.map((node) => `${node.position.x},${node.position.y}`)).size).toBe(nodes.length);
    expect(edges.every((edge) => edge.data.points.length === 2)).toBe(true);
  });

  it("leaves out screens and arrows the placement hasn't placed yet", () => {
    const small = graph();
    const placement = gridPlacement(shapeOf({ nodes: small.nodes.slice(0, 1), edges: [] }));
    expect(placedGraph(small, placement)).toMatchObject({ nodes: [{ id: small.nodes[0]?.id }], edges: [] });
  });
});
