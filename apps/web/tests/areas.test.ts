import { describe, expect, it } from "vitest";
import { link, map, screen } from "../../../packages/core/tests/helpers/maps.js";
import { HOME_AREA, LAUNCH_AREA, screenAreas } from "../src/areas.js";
import { startScreen } from "../src/map-facts.js";
import { indexMap } from "../src/map-index.js";
import { sampleMap } from "./helpers/maps.js";

describe("screenAreas", () => {
  it("gives each screen the screen under the start that the shortest way to it passes through", () => {
    const given = sampleMap();
    const areas = screenAreas(indexMap(given), startScreen(given), undefined);
    expect(Object.fromEntries(areas)).toEqual({
      home: HOME_AREA,
      list: "List",
      detail: "List",
      settings: "Settings",
    });
  });

  it("leaves out a screen the start screen doesn't lead to", () => {
    const given = sampleMap();
    expect(screenAreas(indexMap(given), startScreen(given), undefined).has("help")).toBe(false);
  });

  it("keeps the area of the nearer branch for a screen two branches reach", () => {
    const given = map(
      [screen("home"), screen("a"), screen("b"), screen("c"), screen("shared")],
      [link("home", "a"), link("home", "b"), link("a", "c"), link("c", "shared"), link("b", "shared")],
    );
    expect(screenAreas(indexMap(given), given.screens[0], undefined).get("shared")).toBe("b");
  });

  it("puts the launch screen in the Launch area", () => {
    const given = sampleMap();
    const launch = { ...given.screens[0]!, id: "launch" };
    expect(screenAreas(indexMap(given), startScreen(given), launch).get("launch")).toBe(LAUNCH_AREA);
  });

  it("doesn't follow links back", () => {
    const given = map(
      [screen("home"), screen("a"), screen("b")],
      [link("home", "a"), link("a", "b", { kind: "back" })],
    );
    expect(screenAreas(indexMap(given), given.screens[0], undefined).has("b")).toBe(false);
  });

  it("is empty without a start screen", () => {
    expect(screenAreas(indexMap(map([])), undefined, undefined).size).toBe(0);
  });
});
