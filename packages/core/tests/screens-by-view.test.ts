import { describe, expect, it } from "vitest";
import { oneScreenPerView, type Screen, viewTitle } from "../src/index.js";
import { image, link, map, screen } from "./helpers/maps.js";

const seen = (time: string, key = "") => ({ kind: "default" as const, key, image: image("a"), seenAt: time });

const drawnBy = (view: string, line: number, overrides: Partial<Screen> = {}) => ({
  view,
  source: { file: `${view}.swift`, line },
  ...overrides,
});

describe("oneScreenPerView", () => {
  const create = screen("create", {
    name: "Create a table",
    ...drawnBy("TableSheet", 14, { states: [seen("2026-11-28T10:00:00.000Z")] }),
  });
  const open = screen("open", {
    name: "Your table is open",
    ...drawnBy("TableSheet", 14, { states: [seen("2026-11-28T10:01:00.000Z", "code shown")] }),
  });
  const tables = screen("tables", { name: "Tables", ...drawnBy("TablesScreen", 15) });

  it("shows the screens one view draws as one, named as the first seen, each state after its screen", () => {
    const shown = oneScreenPerView(map([open, tables, create]));
    expect(shown.screens.map(({ id, name }) => [id, name])).toEqual([
      ["create", "Create a table"],
      ["tables", "Tables"],
    ]);
    expect(shown.screens[0]?.states.map(({ kind, key }) => [kind, key])).toEqual([
      ["default", "Create a table"],
      ["other", "Your table is open; code shown"],
    ]);
  });

  it("keeps the purpose the agent gave any of the joined screens, and names their states by it", () => {
    const named = { ...open, purpose: "Share the table" };
    const shown = oneScreenPerView(map([named, create]));
    expect(shown.screens[0]).toMatchObject({ name: "Create a table", purpose: "Share the table" });
    expect(shown.screens[0]?.states.map(({ key }) => key)).toEqual([
      "Create a table",
      "Share the table; code shown",
    ]);
  });

  it("keeps screens of different views, or of none, apart", () => {
    const other = screen("other", { name: "Other", ...drawnBy("TableSheet", 90) });
    const unknown = screen("unknown");
    expect(oneScreenPerView(map([create, other, unknown])).screens.map(({ id }) => id)).toEqual([
      "create",
      "other",
      "unknown",
    ]);
  });

  it("points links at the joined screen and drops the ones between its own states", () => {
    const shown = oneScreenPerView(
      map(
        [tables, create, open],
        [link("tables", "create"), link("create", "open"), link("open", "tables", { trigger: "Tap Back" })],
      ),
    );
    expect(shown.links.map(({ from, to }) => [from, to])).toEqual([
      ["tables", "create"],
      ["create", "tables"],
    ]);
  });
});

describe("oneScreenPerView with elements both screens have", () => {
  it("keeps an element untried until every screen joined has tried it", () => {
    const save = (state: "tried" | "untried") => ({
      key: "button:Save",
      name: "Save",
      state,
      action: "tap" as const,
    });
    const one = screen("one", { ...drawnBy("Sheet", 3), tappables: [save("tried")] });
    const two = screen("two", { ...drawnBy("Sheet", 3), tappables: [save("untried")] });
    expect(oneScreenPerView(map([one, two])).screens[0]?.tappables).toEqual([save("untried")]);
  });
});

describe("viewTitle", () => {
  it("reads a view's name as words, leaving out a last word View", () => {
    expect(["GameScreen", "SettingsView", "TableSheet", "URLPreviewScreen", "View"].map(viewTitle)).toEqual([
      "Game screen",
      "Settings",
      "Table sheet",
      "URL preview screen",
      "View",
    ]);
  });
});
