import { describe, expect, it } from "vitest";
import { mapGraph } from "../src/graph.js";
import { firstShown, mapModel } from "../src/map-model.js";
import { pathTitle } from "../src/paths.js";
import { sampleMap, withLaunchScreen } from "./helpers/maps.js";

describe("mapModel with a launch screen", () => {
  const model = mapModel(withLaunchScreen());

  it("keeps the first screen as the start and the launch screen before it", () => {
    expect(model.launch?.screen.name).toBe("Splash");
    expect(model.start?.id).toBe("home");
    expect(firstShown(model)?.id).toBe("launch");
  });

  it("puts the launch screen in the Launch area and first on the map", () => {
    expect(model.areas.get("launch")).toBe("Launch");
    expect(model.areas.get("home")).toBe("Home");
    expect(mapGraph(model).nodes[0]).toMatchObject({ id: "launch", ariaLabel: "Splash, launch screen" });
  });

  it("starts the paths at the first screen, as without one", () => {
    expect(model.paths.map(pathTitle)).toEqual(mapModel(sampleMap()).paths.map(pathTitle));
  });
});
