import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type ControllerName, linkInCode } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { link, map, screen } from "../../core/tests/helpers/maps.js";
import { checkMap, formatCheck, readCode } from "../src/index.js";
import { controllerTypeNames } from "../src/uikit/controller-match.js";
import { writeApp } from "./helpers/notes-app.js";

const LIST = `import UIKit

final class ListViewController: UITableViewController {}
`;

/**
 * A UIKit notes app: a list, a detail declared twice, a struct named like a view controller, and copies of the list in
 * folders that aren't the app's code.
 */
const UIKIT_APP: Readonly<Record<string, string>> = {
  "Notes/ListViewController.swift": LIST,
  "Notes/DetailViewController.swift": "import UIKit\n\nclass DetailViewController: UIViewController {}\n",
  "Widget/DetailViewController.swift": "import UIKit\n\nclass DetailViewController: UIViewController {}\n",
  "Notes/AboutModel.swift": "struct AboutViewController {}\n",
  "Pods/Kit/ListViewController.swift": LIST,
  ".build/ListViewController.swift": LIST,
  "build/ListViewController.swift": LIST,
};

async function writeFiles(files: Readonly<Record<string, string>>): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-uikit-"));
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
    await writeFile(path.join(folder, file), text);
  }
  return folder;
}

const viewController = (name: string, typeArgument?: string): ControllerName => ({
  kind: "viewController",
  module: "Notes",
  name,
  ...(typeArgument === undefined ? {} : { typeArgument }),
});

describe("the code check on UIKit screens", () => {
  const explored = map(
    [
      screen("list", { name: "Notes", controller: viewController("ListViewController") }),
      screen("detail", { name: "Note", controller: viewController("DetailViewController") }),
      screen("about", { name: "About", controller: viewController("AboutViewController") }),
      screen("unasked", { name: "Launch" }),
    ],
    [link("list", "detail", { trigger: "Tap Groceries", kind: "push" })],
  );

  it("ties a screen to the one class declaring its view controller, outside built and dependency folders", async () => {
    const code = await readCode(await writeFiles(UIKIT_APP), controllerTypeNames(explored));
    const { map: checked, matches } = checkMap(explored, code);
    expect(checked.screens.map(({ id, view, source }) => [id, view, source])).toEqual([
      ["list", "ListViewController", { file: "Notes/ListViewController.swift", line: 3 }],
      ["detail", undefined, undefined],
      ["about", undefined, undefined],
      ["unasked", undefined, undefined],
    ]);
    const summary = formatCheck({ map: checked, matches, skippedLinks: 0 });
    expect(summary).not.toContain("SwiftUI screens in your code");
    expect(summary.split("\n").slice(0, 5)).toEqual([
      "Matched 1 of 4 screens to their code (texts are read in the code's default language):",
      "  Notes: ListViewController, Notes/ListViewController.swift:3 (by its view controller)",
      "  Note: its view controller DetailViewController isn't declared once in the code",
      "  About: its view controller AboutViewController isn't declared once in the code",
      "  Launch: no view found",
    ]);
  });

  it("doesn't count a link from a UIKit screen as missing from the code, since those aren't read yet", async () => {
    const both = map(
      [
        screen("list", { name: "Notes", controller: viewController("ListViewController") }),
        screen("detail", { name: "Note", controller: viewController("DetailViewController") }),
      ],
      [link("list", "detail", { trigger: "Tap Groceries", kind: "push" })],
    );
    const files = { ...UIKIT_APP, "Widget/DetailViewController.swift": "" };
    const { map: checked } = checkMap(
      both,
      await readCode(await writeFiles(files), controllerTypeNames(both)),
    );
    const byId = new Map(checked.screens.map((each) => [each.id, each]));
    expect(checked.screens.every((each) => each.source !== undefined)).toBe(true);
    expect(checked.links.map((each) => linkInCode(each, byId))).toEqual(["not checkable"]);
  });

  it("ties a SwiftUI view shown in UIKit to that view, and never a UIKit screen to a SwiftUI view by its texts", async () => {
    const mixed = map([
      screen("settings", {
        name: "Settings",
        controller: { kind: "swiftUIView", module: "Notes", name: "SettingsView" },
      }),
      screen("home", { name: "Notes", controller: viewController("NotesViewController") }),
    ]);
    const code = await readCode(await writeApp(), controllerTypeNames(mixed));
    const { map: checked, matches } = checkMap(mixed, code);
    expect(checked.screens.map(({ id, view }) => [id, view])).toEqual([
      ["settings", "SettingsView"],
      ["home", undefined],
    ]);
    expect(checked.code?.unreached.map((view) => view.view)).not.toContain("SettingsView");
    expect(matches.map((match) => match.kind)).toEqual(["sure", "none"]);
  });

  it("ties a SwiftUI view declared twice to neither, rather than guessing by its texts", async () => {
    const twice = map([
      screen("settings", {
        name: "Settings",
        controller: { kind: "swiftUIView", module: "Notes", name: "SettingsView" },
      }),
    ]);
    const folder = await writeApp({ "SettingsCopy.swift": "struct SettingsView {}\n" });
    const { matches } = checkMap(twice, await readCode(folder, controllerTypeNames(twice)));
    expect(matches.map((match) => match.kind)).toEqual(["none"]);
  });

  it("ties a screen to a Swift class renamed with @objc(Name), which the app knows by that name", async () => {
    const renamed = map([
      screen("places", {
        name: "Places",
        controller: { kind: "viewController", name: "WMFPlacesViewController" },
      }),
    ]);
    const files = {
      "Places/PlacesViewController.swift":
        "import UIKit\n\n@objc(WMFPlacesViewController)\nclass PlacesViewController: UIViewController {}\n",
    };
    const { map: checked } = checkMap(
      renamed,
      await readCode(await writeFiles(files), controllerTypeNames(renamed)),
    );
    expect(checked.screens.map(({ view, source }) => [view, source])).toEqual([
      ["PlacesViewController", { file: "Places/PlacesViewController.swift", line: 4 }],
    ]);
  });

  it("doesn't take a renamed class for a Swift class the app names with its module", async () => {
    const named = map([screen("places", { name: "Places", controller: viewController("PlacesController") })]);
    const files = {
      "Places/PlacesController.swift": "import UIKit\n\nclass PlacesController: UIViewController {}\n",
      "Legacy/LegacyController.swift":
        "@objc(PlacesController)\nclass LegacyController: UIViewController {}\n",
    };
    const { map: checked } = checkMap(
      named,
      await readCode(await writeFiles(files), controllerTypeNames(named)),
    );
    expect(checked.screens.map(({ source }) => source)).toEqual([
      { file: "Places/PlacesController.swift", line: 3 },
    ]);
  });

  it("says plainly when the folder holds neither SwiftUI screens nor the view controllers named", async () => {
    const folder = await writeFiles({ "Notes/Other.swift": "class Other {}\n" });
    await expect(readCode(folder, new Set(["ListViewController"]))).rejects.toThrow(
      /No screens found in .*: no SwiftUI views, and no UIKit view controllers the map names\./,
    );
  });

  it("ties a screen to the SwiftUI view its view controller hosts, but never to a model", async () => {
    const folder = await writeFiles({
      "Notes/SettingsView.swift":
        'import SwiftUI\n\nstruct SettingsView: View {\n    var body: some View { Text("Settings") }\n}\n',
      "Notes/TabsView.swift":
        'import SwiftUI\n\nstruct TabsView: View {\n    var body: some View { Text("Tabs") }\n}\n',
      "Notes/Hosts.swift": `import SwiftUI

final class SettingsHost: UIHostingController<SettingsView> {}
class TabsHost<Content: View>: UIHostingController<Content> {}
class ItemsController<Item>: UITableViewController {}
class RowsController: ListController<SettingsView> {}

func showTabs() -> UIViewController { TabsHost(rootView: TabsView()) }
`,
      "Notes/Note.swift": "struct Note {}\n",
    });
    const hosted = map(
      [
        screen("settings", { name: "Preferences", controller: viewController("SettingsHost") }),
        screen("tabs", {
          name: "Open",
          controller: viewController("TabsHost", "TabsView"),
        }),
        screen("items", {
          name: "Items",
          controller: viewController("ItemsController", "Note"),
        }),
        screen("rows", { name: "Rows", controller: viewController("RowsController") }),
        screen("list", { name: "List", controller: viewController("ItemsController", "TabsView") }),
      ],
      [],
    );
    const { map: checked } = checkMap(hosted, await readCode(folder, controllerTypeNames(hosted)));
    expect(checked.screens.map(({ id, view }) => [id, view])).toEqual([
      ["settings", "SettingsView"],
      ["tabs", "TabsView"],
      ["items", "ItemsController"],
      ["rows", "RowsController"],
      ["list", "ItemsController"],
    ]);
    expect(checked.code?.unreached).toEqual([]);
  });
});
