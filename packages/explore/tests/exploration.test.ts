import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ConstellationMap } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { Exploration, type ExploredApp } from "../src/exploration.js";
import type { Budget } from "../src/stops.js";
import { untried } from "../src/tappables.js";
import { element } from "./helpers/elements.js";
import { AT_TEN, type FakeScreen, fakeApp, NO_WAIT, TABLES, tempFolder } from "./helpers/fake-app.js";
import { type RecordedScreen, recordedApp } from "./helpers/recorded.js";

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
    expect(join.view).toBe("new");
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

  it("asks the app for each new screen's view controller once, and keeps it", async () => {
    const app = fakeApp({ ...TABLES }, "home");
    const askedOn: string[] = [];
    const exploration = new Exploration({
      app,
      appName: "Tables",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      now: AT_TEN,
      settle: NO_WAIT,
      askController: async () => {
        askedOn.push(app.showing());
        return { kind: "viewController", module: "Tables", name: `${app.showing()}Controller` };
      },
    });
    const home = await exploration.look();
    const join = await exploration.tap({ element: "Join a table" });
    await exploration.back();
    expect(askedOn).toEqual(["home", "join"]);
    const controllerOf = (id: string) => exploration.map().screens.find((each) => each.id === id)?.controller;
    expect(controllerOf(home.screen.id)).toEqual({
      kind: "viewController",
      module: "Tables",
      name: "homeController",
    });
    expect(controllerOf(join.screen.id)).toEqual({
      kind: "viewController",
      module: "Tables",
      name: "joinController",
    });
  });

  it("asks again on a later run, so a screen's changed view controller replaces the earlier one", async () => {
    const app = fakeApp({ ...TABLES }, "home");
    const run = async (name: string, previous?: ConstellationMap) => {
      const exploration = new Exploration({
        app,
        appName: "Tables",
        mapFolder: await tempFolder(),
        budget: ROOMY,
        now: AT_TEN,
        settle: NO_WAIT,
        previous,
        askController: async () => ({ kind: "viewController", name }),
      });
      await exploration.look();
      return exploration.map();
    };
    const later = await run("HomeViewController", await run("OldHomeViewController"));
    expect(later.screens.map((each) => each.controller)).toEqual([
      { kind: "viewController", name: "HomeViewController" },
    ]);
  });

  it("records no view controller when the app can't say", async () => {
    const exploration = new Exploration({
      app: fakeApp({ ...TABLES }, "home"),
      appName: "Tables",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      now: AT_TEN,
      settle: NO_WAIT,
      askController: async () => undefined,
    });
    await exploration.look();
    expect(exploration.map().screens.map((each) => each.controller)).toEqual([undefined]);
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
    expect(back.view).toBe("seen before");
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
    expect(after.screen.tappables).toEqual([
      { key: "button:Settings", name: "Settings", state: "tried", action: "tap" },
    ]);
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

  it("stops at a sign-in screen the app opens on", async () => {
    const { exploration } = await exploring("signIn");
    expect((await exploration.firstLook(async () => undefined)).stop).toEqual({ kind: "sign-in" });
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
    expect(resumed.view).toBe("seen before");
    expect(resumed.screen.tappables.find((each) => each.name === "Join a table")?.state).toBe("tried");
    expect(again.map().links).toEqual(first.exploration.map().links);
    expect(resumed.screen.id).toBe(home.screen.id);
    expect(app.calls).toEqual([]);
  });
});

describe("Exploration on a real app's screens", () => {
  async function watching(start: RecordedScreen) {
    const app = recordedApp(start);
    const exploration = new Exploration({
      app,
      appName: "Cards",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      now: AT_TEN,
      settle: NO_WAIT,
    });
    const seen = async (name: RecordedScreen) => {
      app.show(name);
      return exploration.look();
    };
    return { app, exploration, seen };
  }

  it("names the game screen, which shows only a status pill, after the button that starts the game", async () => {
    const { app, exploration, seen } = await watching("table-open");
    await seen("table-open");
    app.show("game-dealing");
    const game = await exploration.tap({ element: "Start playing" });
    expect(exploration.map().screens.find((each) => each.id === game.screen.id)?.name).toBe(
      "After tapping Start playing",
    );
  });

  it("keeps one Tables screen with a state with groups, an empty state, and its menu as an overlay", async () => {
    const { exploration, seen } = await watching("tables-one-group");
    const groups = await seen("tables-one-group");
    expect((await seen("tables-empty")).screen.id).toBe(groups.screen.id);
    const menu = await seen("menu");
    expect(menu).toMatchObject({ view: "overlay", screen: { id: groups.screen.id } });
    expect(menu.tappables.map((each) => each.name)).toEqual(["Copy code", "Leave table"]);
    expect(menu.screen.tappables.map((each) => each.name)).not.toContain("Copy code");
    const [tables, ...others] = exploration.map().screens;
    expect(others).toEqual([]);
    expect(tables?.name).toBe("Tables");
    expect(tables?.states.map(({ kind, key }) => [kind, key])).toEqual([
      ["default", "list items"],
      ["empty", ""],
      ["overlay", "menu: Copy code, Leave table"],
    ]);
  });

  it("marks a menu's item tried on the menu, not on the screen beneath", async () => {
    const { exploration, seen } = await watching("tables-one-group");
    await seen("tables-one-group");
    await seen("menu");
    const after = await exploration.tap({ element: "Copy code" });
    const overlay = after.screen.states.find((state) => state.kind === "overlay");
    expect(overlay?.tappables?.find((each) => each.name === "Copy code")?.state).toBe("tried");
    expect(exploration.untriedLeft.elements).toBe(untried(after.screen.tappables).length);
  });

  it("isn't done while a menu's actions are untried, even with every control on the screen tried", async () => {
    const { exploration: first, seen } = await watching("tables-one-group");
    await seen("tables-one-group");
    await seen("menu");
    const allButSettings = first.map().screens.map((screen) => ({
      ...screen,
      tappables: screen.tappables.map((each) =>
        each.key === "button:home-settings" ? each : { ...each, state: "tried" as const },
      ),
    }));
    const again = new Exploration({
      app: recordedApp("tables-one-group"),
      appName: "Cards",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      previous: { ...first.map(), screens: allButSettings },
      settle: NO_WAIT,
    });
    const after = await again.tap({ element: "home-settings" });
    expect(untried(after.screen.tappables)).toEqual([]);
    expect(after.stop).toBeUndefined();
    expect(again.untriedLeft).toEqual({ elements: 1, screens: 1 });
  });

  it("starts afresh from a version 1 map, whose screen ids can't match any more", async () => {
    const { exploration: first } = await watching("tables-one-group");
    await first.look();
    const old = { ...first.map(), version: 1 as const };
    const again = new Exploration({
      app: recordedApp("join"),
      appName: "Cards",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      previous: old,
      settle: NO_WAIT,
    });
    await again.look();
    expect(again.map().screens.map((screen) => screen.name)).toEqual(["Join a table"]);
  });

  it("takes the screen as settled only once its content holds still, not just its skeleton", async () => {
    const app = recordedApp("tables-empty");
    let reads = 0;
    const loading: ExploredApp = {
      ...app,
      describeScreen: async () => {
        reads += 1;
        app.show(reads === 2 ? "tables-one-group" : "tables-empty");
        return app.describeScreen();
      },
    };
    const exploration = new Exploration({
      app: loading,
      appName: "Cards",
      mapFolder: await tempFolder(),
      budget: ROOMY,
      settle: { intervalMs: 0, limitMs: 1_000 },
    });
    expect((await exploration.look()).screen.states.map((state) => state.key)).toEqual([""]);
    expect(reads).toBe(4);
  });

  it("keeps one game screen with a state for each status", async () => {
    const { exploration, seen } = await watching("game-dealing");
    await seen("game-dealing");
    await seen("game-draw");
    await seen("game-dealing");
    const [game, ...others] = exploration.map().screens;
    expect(others).toEqual([]);
    expect(game?.states.map((each) => each.kind)).toEqual(["default", "other"]);
  });

  it("keeps one Join sheet when an AutoFill tooltip shows over it", async () => {
    const { exploration, seen } = await watching("join");
    await seen("join");
    await seen("join-autofill");
    expect(exploration.map().screens.map((screen) => [screen.name, screen.states.length])).toEqual([
      ["Join a table", 1],
    ]);
  });

  it("makes a menu seen first its own screen, since nothing is under it", async () => {
    const { exploration, seen } = await watching("menu");
    expect((await seen("menu")).view).toBe("new");
    expect(exploration.map().screens).toHaveLength(1);
  });
});
