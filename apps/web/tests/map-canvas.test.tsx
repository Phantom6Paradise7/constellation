import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MapCanvas } from "../src/map-canvas.js";
import { mapModel } from "../src/map-model.js";
import { sampleMap, withLaunchScreen } from "./helpers/maps.js";

/** Engines started so far; their layouts never finish, as with a large map. */
const engines = vi.hoisted(() => [] as { terminateWorker: () => void }[]);
vi.mock("../src/layout-engine.js", () => ({
  startLayoutEngine: () => {
    const engine = { layout: () => new Promise(() => undefined), terminateWorker: vi.fn() };
    engines.push(engine);
    return engine;
  },
}));

const canvas = (model = mapModel(sampleMap())) => (
  <MapCanvas model={model} highlight={undefined} selectedId={undefined} onSelect={vi.fn()} />
);

describe("MapCanvas", () => {
  it("stops its layout's worker when it goes away, and an old one when the map's shape changes", () => {
    engines.length = 0;
    const { rerender, unmount } = render(canvas());
    expect(screen.getByText("Laying out the map…")).toBeInTheDocument();
    const first = engines.at(-1);
    rerender(canvas(mapModel(withLaunchScreen())));
    expect(first?.terminateWorker).toHaveBeenCalled();
    const second = engines.at(-1);
    expect(second).not.toBe(first);
    unmount();
    expect(second?.terminateWorker).toHaveBeenCalled();
  });
});
