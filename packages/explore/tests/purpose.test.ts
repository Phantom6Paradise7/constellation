import { describe, expect, it } from "vitest";
import { Exploration } from "../src/exploration.js";
import type { Budget } from "../src/stops.js";
import { describeSighting } from "../src/tools.js";
import { AT_TEN, fakeApp, NO_WAIT, TABLES, tempFolder } from "./helpers/fake-app.js";

const ROOMY: Budget = { maxActions: 50, maxActionsWithoutNewScreen: 10 };

async function exploring(mapFolder?: string, previous?: Exploration) {
  return new Exploration({
    app: fakeApp(TABLES, "home"),
    appName: "Tables",
    mapFolder: mapFolder ?? (await tempFolder()),
    budget: ROOMY,
    now: AT_TEN,
    settle: NO_WAIT,
    ...(previous === undefined ? {} : { previous: previous.map() }),
  });
}

describe("naming a screen by its purpose", () => {
  it("asks the agent to name a screen until it is named, and then shows the name it gave", async () => {
    const exploration = await exploring();
    const home = await exploration.look();
    expect(describeSighting(home)).toContain("Not named yet: call name with what this screen is for");
    const named = await exploration.namePurpose("Table list");
    expect(describeSighting(named)).not.toContain("Not named yet");
    expect(describeSighting(named)).toContain(`Screen ${home.screen.id} "Table list"`);
  });

  it("keeps the purpose on a later run", async () => {
    const first = await exploring();
    const home = await first.look();
    await first.namePurpose("Table list");
    const again = await exploring(undefined, first);
    const resumed = await again.look();
    expect(describeSighting(resumed)).not.toContain("Not named yet");
    expect(again.map().screens.find((screen) => screen.id === home.screen.id)?.purpose).toBe("Table list");
  });

  it("can't name a screen before looking at one", async () => {
    const exploration = await exploring();
    await expect(exploration.namePurpose("Table list")).rejects.toThrow("Look at the screen first.");
  });

  it("keeps the name the screen shows for the code check, beside its purpose", async () => {
    const exploration = await exploring();
    const home = await exploration.look();
    await exploration.namePurpose("Table list");
    const screen = exploration.map().screens.find((each) => each.id === home.screen.id);
    expect(screen?.name).toBe(home.screen.name);
    expect(screen?.purpose).toBe("Table list");
  });

  it("still says exploring has stopped after naming the screen", async () => {
    const exploration = new Exploration({
      app: fakeApp(TABLES, "home"),
      appName: "Tables",
      mapFolder: await tempFolder(),
      budget: { maxActions: 1, maxActionsWithoutNewScreen: 10 },
      now: AT_TEN,
      settle: NO_WAIT,
    });
    await exploration.tap({ element: "Join a table" });
    const named = await exploration.namePurpose("Join a table");
    expect(named.stop).toEqual({ kind: "actions-spent" });
  });

  it("tells the agent to name a new screen before stopping", () => {
    const text = describeSighting({
      screen: { id: "home", name: "Tables", states: [], tappables: [] },
      view: "new",
      elements: [],
      tappables: [],
      elsewhere: undefined,
      stop: { kind: "time-up" },
    });
    expect(text).toContain("Name this screen, then call done.");
  });
});
