import { describe, expect, it } from "vitest";
import { mapGraph, screenLabel } from "../src/graph.js";
import { mapModel } from "../src/map-model.js";
import { sampleMap } from "./helpers/maps.js";

const graphOf = () => mapGraph(mapModel(sampleMap()));

describe("mapGraph", () => {
  it("orders screens from the start screen as a visitor meets them, unreached ones last", () => {
    expect(graphOf().nodes.map((node) => node.id)).toEqual(["home", "list", "settings", "detail", "help"]);
  });

  it("names each screen for screen readers with its states, overlays and whether it's the start", () => {
    const nodes = new Map(graphOf().nodes.map((node) => [node.id, node]));
    expect(nodes.get("home")?.ariaLabel).toBe("Home, start screen");
    expect(nodes.get("settings")?.ariaLabel).toBe("Settings, 2 states, 1 overlay");
  });

  it("draws every link between the same two screens as one arrow labeled with each trigger", () => {
    const { edges } = graphOf();
    expect(edges).toHaveLength(4);
    expect(edges.find((edge) => edge.target === "settings")?.data.label).toBe("Tap Settings or Swipe left");
  });

  it("gives an empty map no nodes or edges", () => {
    expect(mapGraph(mapModel({ ...sampleMap(), screens: [], links: [] }))).toEqual({ nodes: [], edges: [] });
  });
});

describe("screenLabel", () => {
  it("says only the name for a plain screen", () => {
    const detail = sampleMap().screens.find((screen) => screen.id === "detail")!;
    expect(screenLabel(detail, undefined)).toBe("Detail");
  });
});
