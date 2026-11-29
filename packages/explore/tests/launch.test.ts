import { serializeMap } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { Exploration } from "../src/exploration.js";
import { DEFAULT_BUDGET } from "../src/explore.js";
import { recordLaunchScreen } from "../src/launch.js";
import { LAUNCH_SCREEN, LAUNCH_TRIGGER } from "../src/launch-names.js";
import {
  AT_TEN,
  blankPicture,
  fakeApp,
  NO_WAIT,
  pictureOf,
  splashPicture,
  TABLES,
  tempFolder,
} from "./helpers/fake-app.js";

async function launchedWith(launch: Uint8Array | undefined, previous?: Exploration) {
  const mapFolder = await tempFolder();
  const app = fakeApp(TABLES, "home", launch);
  const exploration = new Exploration({
    app,
    appName: "Tables",
    mapFolder,
    budget: DEFAULT_BUDGET,
    now: AT_TEN,
    settle: NO_WAIT,
    previous: previous?.map(),
  });
  await exploration.look();
  await recordLaunchScreen(exploration, app, mapFolder);
  return exploration.map();
}

describe("recordLaunchScreen", () => {
  it("records a launch screen that differs from the first screen, with the link the app follows by itself", async () => {
    const map = await launchedWith(await splashPicture());
    const splash = map.screens.find((screen) => screen.id === LAUNCH_SCREEN.id);
    expect(splash).toMatchObject({ name: "Splash", tappables: [] });
    expect(splash?.states).toHaveLength(1);
    const home = map.screens.find((screen) => screen.name === "Tables");
    expect(map.links).toEqual([
      { from: LAUNCH_SCREEN.id, to: home?.id, trigger: LAUNCH_TRIGGER, kind: "auto", confirmed: true },
    ]);
  });

  it("skips a launch picture that shows the first screen already", async () => {
    const map = await launchedWith(await pictureOf("home"));
    expect(map.screens.map((screen) => screen.name)).toEqual(["Tables"]);
    expect(map.links).toEqual([]);
  });

  it("skips a blank launch picture and an app without one", async () => {
    expect((await launchedWith(await blankPicture())).screens).toHaveLength(1);
    expect((await launchedWith(undefined)).screens).toHaveLength(1);
  });

  it("records the same map for the same launch", async () => {
    const picture = await splashPicture();
    expect(serializeMap(await launchedWith(picture))).toBe(serializeMap(await launchedWith(picture)));
  });

  it("drops an earlier run's launch screen when this run's app opens without one", async () => {
    const mapFolder = await tempFolder();
    const earlierApp = fakeApp(TABLES, "home", await splashPicture());
    const earlier = new Exploration({
      app: earlierApp,
      appName: "Tables",
      mapFolder,
      budget: DEFAULT_BUDGET,
      settle: NO_WAIT,
    });
    await earlier.look();
    await recordLaunchScreen(earlier, earlierApp, mapFolder);
    const map = await launchedWith(await pictureOf("home"), earlier);
    expect(map.screens.map((screen) => screen.id)).not.toContain(LAUNCH_SCREEN.id);
    expect(map.links).toEqual([]);
  });

  it("keeps an earlier run's launch screen when this run's picture was taken before anything was drawn", async () => {
    const mapFolder = await tempFolder();
    const earlierApp = fakeApp(TABLES, "home", await splashPicture());
    const earlier = new Exploration({
      app: earlierApp,
      appName: "Tables",
      mapFolder,
      budget: DEFAULT_BUDGET,
      settle: NO_WAIT,
    });
    await earlier.look();
    await recordLaunchScreen(earlier, earlierApp, mapFolder);
    const map = await launchedWith(await blankPicture(), earlier);
    expect(map.screens.map((screen) => screen.id)).toContain(LAUNCH_SCREEN.id);
  });

  it("replaces the link an earlier run's launch screen had", async () => {
    const mapFolder = await tempFolder();
    const earlierApp = fakeApp(TABLES, "settings", await splashPicture());
    const earlier = new Exploration({
      app: earlierApp,
      appName: "Tables",
      mapFolder,
      budget: DEFAULT_BUDGET,
      settle: NO_WAIT,
    });
    await earlier.look();
    await recordLaunchScreen(earlier, earlierApp, mapFolder);
    const map = await launchedWith(await splashPicture(), earlier);
    const home = map.screens.find((screen) => screen.name === "Tables");
    expect(map.links.filter((link) => link.from === LAUNCH_SCREEN.id).map((link) => link.to)).toEqual([
      home?.id,
    ]);
  });
});
