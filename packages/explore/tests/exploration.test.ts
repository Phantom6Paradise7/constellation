import { readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Budget, Exploration } from "../src/exploration.js";
import { element } from "./helpers/elements.js";
import { AT_TEN, type FakeScreen, fakeApp, NO_WAIT, TABLES, tempFolder } from "./helpers/fake-app.js";

const ROOMY: Budget = { maxActions: 50, maxActionsWithoutNewScreen: 10 };

async function exploring(
  start = "home",
  budget = ROOMY,
  screens: Record<string, FakeScreen> = { ...TABLES },
) {
  const app = fakeApp(screens, start);
  const mapFolder = await tempFolder();
  const exploration = new Exploration({
    app,
    appName: "Tables",
    mapFolder,
    budget,
    now: AT_TEN,
    settle: NO_WAIT,
  });
  return { app, exploration, mapFolder };
}

describe("Exploration", () => {
  it("records a link for a tap that leads to another screen", async () => {
    const { exploration } = await exploring();
    const home = await exploration.look();
    const join = await exploration.tap({ element: "Join a table" });
    expect(join.isNew).toBe(true);
    expect(exploration.map().links).toEqual([
      {
        from: home.screen.id,
        to: join.screen.id,
        trigger: "Tap Join a table",
        kind: "other",
        confirmed: true,
      },
    ]);
  });

  it("records no link for a tap that stays on the same screen", async () => {
    const { exploration } = await exploring("join");
    await exploration.tap({ element: "Code" });
    expect(exploration.map().links).toEqual([]);
  });

  it("knows a screen it comes back to, and screenshots each screen once", async () => {
    const { app, exploration, mapFolder } = await exploring();
    const home = await exploration.look();
    await exploration.tap({ element: "Join a table" });
    const back = await exploration.back();
    expect(back.screen.id).toBe(home.screen.id);
    expect(back.isNew).toBe(false);
    expect(app.calls.filter((call) => call === "screenshot")).toHaveLength(2);
    expect(await readdir(path.join(mapFolder, "images"))).toHaveLength(2);
  });

  it("goes back with the navigation bar's back button, else by swiping a sheet down", async () => {
    const { app, exploration } = await exploring();
    await exploration.tap({ element: "Settings" });
    const home = await exploration.back();
    expect(home.screen.name).toBe("Tables");
    expect(app.calls.at(-1)).toBe("tap 38,65");
    await exploration.tap({ element: "Join a table" });
    await exploration.back();
    expect(app.calls.at(-1)).toBe("swipe");
    expect(
      exploration
        .map()
        .links.filter((link) => link.kind === "back")
        .map((link) => link.trigger),
    ).toEqual(["Tap Back", "Swipe down"]);
  });

  it("names a tap by position after the element under it", async () => {
    const { exploration } = await exploring();
    await exploration.tap({ x: 200, y: 175 });
    expect(exploration.map().links.map((link) => link.trigger)).toEqual(["Tap Settings"]);
  });

  it("lists what is untried, and crosses off what was tapped", async () => {
    const { exploration } = await exploring();
    const names = (sighting: { screen: { tappables: { name: string; state: string }[] } }) =>
      sighting.screen.tappables.filter((each) => each.state === "untried").map((each) => each.name);
    expect(names(await exploration.look())).toEqual(["Join a table", "Settings"]);
    await exploration.tap({ element: "Join a table" });
    expect(names(await exploration.back())).toEqual(["Settings"]);
  });

  it("skips risky elements and refuses to tap them", async () => {
    const { app, exploration } = await exploring("settings");
    const settings = await exploration.look();
    expect(settings.screen.tappables.find((each) => each.name === "Delete account")?.state).toBe(
      "skipped-risky",
    );
    await expect(exploration.tap({ element: "Delete account" })).rejects.toThrow(/looks risky/);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toEqual([]);
  });

  it("gives the way to untried elements over the links it has seen", async () => {
    const { exploration } = await exploring();
    await exploration.tap({ element: "Join a table" });
    await exploration.tap({ element: "Code" });
    await exploration.type("ABC");
    const home = await exploration.back();
    await exploration.tap({ element: "Join a table" });
    const join = await exploration.look();
    expect(home.screen.name).toBe("Tables");
    expect(join.elsewhere).toEqual({
      screen: home.screen.id,
      name: "Tables",
      untried: 1,
      steps: ["Swipe down"],
    });
  });

  it("refuses a risky element tapped by position too", async () => {
    const { app, exploration } = await exploring("settings");
    await expect(exploration.tap({ x: 200, y: 125 })).rejects.toThrow(/"Delete account" looks risky/);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toEqual([]);
  });

  it("refuses the second of two risky controls with the same name, tapped by position", async () => {
    const screens = { home: { title: "Bin", controls: [{ label: "Delete" }, { label: "Delete" }] } };
    const { app, exploration } = await exploring("home", ROOMY, screens);
    await expect(exploration.tap({ x: 200, y: 175 })).rejects.toThrow(/"Delete" looks risky/);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toEqual([]);
  });

  it("refuses a safe-named text inside a risky control, judging the control", async () => {
    const screen = [
      element("button", undefined, {
        id: "deleteAccountButton",
        children: [element("text", "Are you sure?", { id: "confirmationText" })],
      }),
    ];
    const app = { ...fakeApp(TABLES, "home"), describeScreen: async () => screen };
    const exploration = new Exploration({
      app,
      appName: "T",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      settle: NO_WAIT,
    });
    await expect(exploration.tap({ element: "confirmationText" })).rejects.toThrow(/looks risky/);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toEqual([]);
  });

  it("marks the control under a tapped point tried, not the text inside it", async () => {
    const button = { role: "button", label: "Settings", frame: [0, 100, 400, 50] as const };
    const screen = [
      {
        role: "application",
        frame: [0, 0, 400, 800] as const,
        children: [
          {
            ...button,
            children: [{ role: "text", label: "Settings", frame: [20, 110, 100, 30] as const, children: [] }],
          },
        ],
      },
    ];
    const app = { ...fakeApp(TABLES, "home"), describeScreen: async () => screen };
    const exploration = new Exploration({
      app,
      appName: "T",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      settle: NO_WAIT,
    });
    const after = await exploration.tap({ x: 60, y: 125 });
    expect(after.screen.tappables).toEqual([{ key: "button:Settings", name: "Settings", state: "tried" }]);
  });

  it("counts a text field tried once something is typed in it, so focusing it doesn't end exploring", async () => {
    const { app, exploration } = await exploring("join");
    expect((await exploration.tap({ element: "Code" })).stop).toBeUndefined();
    expect((await exploration.type("ABC")).stop).toEqual({ kind: "all-tried" });
    expect(app.calls.at(-1)).toBe("type ABC");
  });

  it("refuses a risky element even when its name reads safe", async () => {
    const screens = { pay: { title: "Pay", controls: [{ label: "Confirm, Pay $5" }, { label: "Cancel" }] } };
    const { app, exploration } = await exploring("pay", ROOMY, screens);
    await expect(exploration.tap({ element: "Confirm, Pay $5" })).rejects.toThrow(/looks risky/);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toEqual([]);
  });

  it("writes triggers without numbers and taps whole points, so runs record the same links", async () => {
    const screens = {
      home: { title: "Home", controls: [{ label: "3 players", opens: "players" }, { label: "Help" }] },
      players: { title: "Players", controls: [] },
    };
    const { app, exploration } = await exploring("home", ROOMY, screens);
    await exploration.tap({ x: 60.4, y: 119.6 });
    expect(app.calls).toContain("tap 60,120");
    expect(exploration.map().links.map((link) => link.trigger)).toEqual(["Tap # players"]);
  });

  it("doesn't count a first screen with nothing to tap yet as explored", async () => {
    const screens = { splash: { title: "Loading", controls: [] } };
    const { exploration } = await exploring("splash", ROOMY, screens);
    expect((await exploration.look()).stop).toBeUndefined();
  });

  it("stops once every element on every screen found is tried or skipped", async () => {
    const screens = {
      home: { title: "Home", controls: [{ label: "Help", opens: "help" }] },
      help: { title: "Help", controls: [] },
    };
    const { exploration } = await exploring("home", ROOMY, screens);
    expect((await exploration.look()).stop).toBeUndefined();
    expect((await exploration.tap({ element: "Help" })).stop).toEqual({ kind: "all-tried" });
    expect(await exploration.stopped).toEqual({ kind: "all-tried" });
  });

  it("stops after enough actions in a row find no new screen, and then does nothing more", async () => {
    const { app, exploration } = await exploring("join", { maxActions: 50, maxActionsWithoutNewScreen: 2 });
    await exploration.type("ABC");
    const second = await exploration.type("DEF");
    expect(second.stop).toEqual({ kind: "nothing-new" });
    await exploration.type("GHI");
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual(["type ABC", "type DEF"]);
  });

  it("stops at the action limit", async () => {
    const { exploration } = await exploring("join", { maxActions: 1, maxActionsWithoutNewScreen: 10 });
    expect((await exploration.type("ABC")).stop).toEqual({ kind: "actions-spent" });
  });

  it("stops at a screen that asks to sign in", async () => {
    const { exploration } = await exploring("signIn");
    expect((await exploration.look()).stop).toEqual({ kind: "sign-in" });
  });

  it("carries on from an earlier run's map: known screens, links and what was tried", async () => {
    const first = await exploring();
    const home = await first.exploration.look();
    await first.exploration.tap({ element: "Join a table" });
    const app = fakeApp(TABLES, "home");
    const again = new Exploration({
      app,
      appName: "Tables",
      mapFolder: first.mapFolder,
      budget: ROOMY,
      previous: first.exploration.map(),
      settle: NO_WAIT,
    });
    const resumed = await again.look();
    expect(resumed.isNew).toBe(false);
    expect(resumed.screen.tappables.find((each) => each.name === "Join a table")?.state).toBe("tried");
    expect(again.map().links).toEqual(first.exploration.map().links);
    expect(resumed.screen.id).toBe(home.screen.id);
    expect(app.calls).toEqual([]);
  });
});
