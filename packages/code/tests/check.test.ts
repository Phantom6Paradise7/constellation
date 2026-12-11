import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type ConstellationMap,
  MAP_FILE,
  oneScreenPerView,
  parseMap,
  serializeMap,
  type Tappable,
} from "@codual/constellation-core";
import { beforeAll, describe, expect, it } from "vitest";
import { image, link, map, screen } from "../../core/tests/helpers/maps.js";
import { type CodeApp, checkMap, checkProject, formatCheck, readCode } from "../src/index.js";
import { NOTES_APP, writeApp } from "./helpers/notes-app.js";

const tappable = (key: string, name: string): Tappable => ({ key, name, state: "tried", action: "tap" });

/** The notes app as exploring saw it: the compose sheet twice, once per mode, and the archive with nothing to go on. */
const explored = (): ConstellationMap =>
  map(
    [
      screen("home", { name: "Notes", tappables: [tappable("button:home-settings", "Settings")] }),
      screen("new", { name: "New note", tappables: [tappable("textField:note-field", "note-field")] }),
      screen("edit", {
        name: "Edit note",
        states: [{ kind: "default", key: "", image: image("b"), seenAt: "2026-11-28T10:05:00.000Z" }],
        tappables: [tappable("textField:note-field", "note-field")],
      }),
      screen("settings", {
        name: "Settings",
        tappables: [tappable("switch:sync-cloud", "Sync with your other devices")],
      }),
      screen("archive", { name: "After tapping Archive" }),
    ],
    [
      link("home", "new", { trigger: "Tap New note", kind: "other" }),
      link("new", "edit", { trigger: "Tap Save", kind: "other" }),
      link("home", "settings", { trigger: "Tap Settings", kind: "other" }),
      link("settings", "home", { trigger: "Swipe down", kind: "back" }),
      link("home", "archive", { trigger: "Tap Archive" }),
    ],
  );

let code: CodeApp;
beforeAll(async () => {
  code = await readCode(await writeApp());
});

describe("checkMap", () => {
  it("gives each screen it is sure of its view and where it's declared, keeping the name exploring gave it", () => {
    const { map: checked } = checkMap(explored(), code);
    expect(checked.screens.map(({ id, name, view, source }) => [id, name, view, source])).toEqual([
      ["home", "Notes", "HomeScreen", { file: "HomeScreen.swift", line: 3 }],
      ["new", "New note", "ComposeSheet", { file: "ComposeSheet.swift", line: 3 }],
      ["edit", "Edit note", "ComposeSheet", { file: "ComposeSheet.swift", line: 3 }],
      ["settings", "Settings", "SettingsView", { file: "SettingsView.swift", line: 3 }],
      ["archive", "After tapping Archive", undefined, undefined],
    ]);
  });

  it("gives each link the code opens the line that opens it, and none to one it can't check", () => {
    const { map: checked } = checkMap(explored(), code);
    expect(checked.links.map(({ from, to, source }) => [from, to, source?.line])).toEqual([
      ["home", "new", 21],
      ["new", "edit", undefined],
      ["home", "settings", 20],
      ["settings", "home", undefined],
      ["home", "archive", undefined],
    ]);
  });

  it("counts only the links the code can say anything about", () => {
    expect(formatCheck(checkMap(explored(), code))).toContain(
      "Found 2 of 2 checkable links in the code; 3 can't be checked",
    );
  });

  it("shows two screens of the same view as one, and screens of different views apart", () => {
    const shown = oneScreenPerView(checkMap(explored(), code).map);
    expect(shown.screens.map((each) => [each.name, each.states.map((state) => state.key)])).toEqual([
      ["Notes", [""]],
      ["New note", ["New note", "Edit note"]],
      ["Settings", [""]],
      ["After tapping Archive", [""]],
    ]);
  });

  it("lists the screens the code declares that weren't reached, with how the code opens each", () => {
    const { map: checked } = checkMap(explored(), code);
    expect(checked.code).toEqual({
      views: 5,
      unreached: [
        {
          view: "AboutScreen",
          source: { file: "AboutScreen.swift", line: 3 },
          openedFrom: [
            { view: "SettingsView", opening: "push", source: { file: "SettingsView.swift", line: 11 } },
          ],
        },
        {
          view: "ArchiveScreen",
          source: { file: "ArchiveScreen.swift", line: 3 },
          openedFrom: [
            { view: "HomeScreen", opening: "push", source: { file: "HomeScreen.swift", line: 13 } },
          ],
        },
      ],
    });
  });

  it("counts the view the app starts on as reached once the app was seen open", () => {
    const { map: checked } = checkMap(map([screen("archive", { name: "Old notes" })]), code);
    expect(checked.code?.unreached.map((each) => each.view)).toEqual([
      "AboutScreen",
      "ArchiveScreen",
      "ComposeSheet",
      "SettingsView",
    ]);
  });

  it("clears what an earlier check found that no longer holds", () => {
    const stale = map(
      [
        screen("odd", { name: "Somewhere", view: "OldScreen", source: { file: "Old.swift", line: 1 } }),
        screen("b"),
      ],
      [link("odd", "b", { source: { file: "Old.swift", line: 9 } })],
    );
    const { map: checked } = checkMap(stale, code);
    expect(checked.screens[0]).toEqual(screen("odd", { name: "Somewhere" }));
    expect(checked.links[0]?.source).toBeUndefined();
  });

  it("refuses a map whose screen ids come from an older Constellation", () => {
    expect(() => checkMap({ ...explored(), version: 1 }, code)).toThrow(/Explore again before checking/);
  });

  it("writes a map of the current version that reads back, from an older one", () => {
    const { map: checked } = checkMap(explored(), code);
    const text = serializeMap(checked);
    expect(explored().version).toBeLessThan(checked.version);
    expect(serializeMap(parseMap(text))).toBe(text);
  });

  it("writes the same map whatever order the screens and links came in", () => {
    const original = explored();
    const shuffled = {
      ...original,
      screens: [...original.screens].reverse(),
      links: [...original.links].reverse(),
    };
    expect(serializeMap(checkMap(shuffled, code).map)).toBe(serializeMap(checkMap(original, code).map));
  });
});

describe("checkProject", () => {
  it("checks the map in the project and writes it back, and says what it found", async () => {
    const folder = await writeApp();
    const mapFolder = path.join(folder, ".constellation");
    await mkdir(mapFolder);
    await writeFile(path.join(mapFolder, MAP_FILE), serializeMap(explored()));
    const result = await checkProject(folder, mapFolder);
    expect(parseMap(await readFile(path.join(mapFolder, MAP_FILE), "utf8"))).toEqual(
      parseMap(serializeMap(result.map)),
    );
    expect(formatCheck(result)).toContain(
      "Missing 2 screens: About screen, Archive screen. Constellation looks for them the next time it explores. Counts SwiftUI screens so far.",
    );
  });

  it("says to explore first when there's no map yet, without the folder's path", async () => {
    const folder = await writeApp();
    await expect(checkProject(folder, path.join(folder, ".constellation"))).rejects.toThrow(
      new Error("There's no map to check yet. Run constellation explore first."),
    );
  });

  it("leaves a home-screen widget out of the code's screens, since it's never one to explore", async () => {
    const withWidget = await readCode(
      await writeApp({
        "NotesWidget.swift": `import WidgetKit
import SwiftUI

struct NotesWidgetView: View {
    var body: some View { Text("Latest note") }
}
`,
      }),
    );
    expect(withWidget.views.map((view) => view.name)).not.toContain("NotesWidgetView");
    expect(withWidget.views.map((view) => view.name)).toContain("SettingsView");
  });

  it("says plainly when the folder holds no screens", async () => {
    const folder = await writeApp(Object.fromEntries(Object.keys(NOTES_APP).map((file) => [file, null])));
    await expect(readCode(folder)).rejects.toThrow(/No screens found/);
  });
});
