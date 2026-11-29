import type { Screen, Tappable } from "@codual/constellation-core";
import { beforeAll, describe, expect, it } from "vitest";
import { map, screen } from "../../core/tests/helpers/maps.js";
import { type CodeApp, matchScreens, readCode } from "../src/index.js";
import { writeApp } from "./helpers/notes-app.js";

const tappable = (key: string, name: string): Tappable => ({ key, name, state: "tried", action: "tap" });

let code: CodeApp;
beforeAll(async () => {
  code = await readCode(await writeApp());
});

/** Each screen's view, or its match's kind when it isn't sure. */
const viewOf = (screens: Screen[], app = code) =>
  matchScreens(map(screens), app).map((match) => (match.kind === "sure" ? match.view.name : match.kind));

describe("matchScreens", () => {
  it("finds the view whose code writes the screen's title and its elements' ids and labels", () => {
    const home = screen("home", { name: "Notes", tappables: [tappable("button:home-settings", "Settings")] });
    expect(viewOf([home])).toEqual(["HomeScreen"]);
  });

  it("finds the view whose code gives an element's id, interpolated or not", () => {
    const settings = screen("settings", {
      name: "Untitled screen",
      tappables: [tappable("switch:sync-cloud", "Sync")],
    });
    const home = screen("home", {
      name: "Untitled screen",
      tappables: [tappable("button:action-new", "Add")],
    });
    expect(matchScreens(map([settings, home]), code)).toMatchObject([
      { view: { name: "SettingsView" }, confidence: 0.4 },
      { view: { name: "HomeScreen" }, confidence: 0.4 },
    ]);
  });

  it("finds the view whose code writes a title it works out, from its literals", () => {
    const compose = screen("compose", {
      name: "Edit note",
      tappables: [tappable("textField:note-field", "note-field")],
    });
    expect(viewOf([compose])).toEqual(["ComposeSheet"]);
  });

  it("takes an alert a view opens as that view's, not as another view", () => {
    const alert = screen("alert", {
      name: "Delete this note?",
      tappables: [tappable("button:Delete", "Delete"), tappable("button:Cancel", "Cancel")],
    });
    expect(viewOf([alert])).toEqual(["HomeScreen"]);
  });

  it("isn't sure of a screen with only its title to go on", () => {
    expect(viewOf([screen("archive", { name: "Old notes" })])).toEqual(["unsure"]);
  });

  it("isn't sure of a screen whose title comes from data, with one label to go on", () => {
    const note = screen("note", { name: "Groceries", tappables: [tappable("button:Save", "Save")] });
    expect(viewOf([note])).toEqual(["unsure"]);
  });

  it("never takes a title that is only a view's name as that view's", () => {
    expect(viewOf([screen("archive", { name: "Archive screen" })])).toEqual(["none"]);
  });

  it("isn't sure when two views bear a screen out as well as each other", () => {
    const shared = screen("shared", { name: "Settings", tappables: [tappable("button:Done", "Done")] });
    expect(viewOf([shared])).toEqual(["unsure"]);
  });

  it("doesn't count what other types and previews in the view's file write as the view's", async () => {
    const withNeighbors = await readCode(
      await writeApp({
        "ArchiveScreen.swift": `import SwiftUI

struct ArchiveScreen: View {
    var body: some View {
        List { Text("Nothing archived") }
            .navigationTitle("Old notes")
    }
}

struct ArchivedRow: View {
    var body: some View {
        Button("Restore") {}.accessibilityIdentifier("restore-note")
    }
}

#Preview {
    Text("Preview only").accessibilityIdentifier("preview-note")
}
`,
      }),
    );
    const archive = withNeighbors.views.find((view) => view.name === "ArchiveScreen");
    expect([...(archive?.texts.exact ?? [])].sort()).toEqual(["nothing archived", "old notes"]);
    const row = screen("row", { name: "Restore", tappables: [tappable("button:restore-note", "Restore")] });
    expect(viewOf([row], withNeighbors)).toEqual(["none"]);
  });

  it("counts what the parts a view places directly write, as a view's own", async () => {
    const withRow = await readCode(
      await writeApp({
        "ArchiveScreen.swift": `import SwiftUI

struct ArchiveScreen: View {
    var body: some View {
        List { ArchivedRow() }
            .navigationTitle("Old notes")
    }
}
`,
        "ArchivedRow.swift": `import SwiftUI

struct ArchivedRow: View {
    var body: some View {
        Button("Restore") {}.accessibilityIdentifier("restore-note")
    }
}
`,
      }),
    );
    const archive = screen("archive", {
      name: "Old notes",
      tappables: [tappable("button:restore-note", "Restore")],
    });
    expect(viewOf([archive], withRow)).toEqual(["ArchiveScreen"]);
  });

  it("doesn't count a screen a view places as its part", async () => {
    const placing = await readCode(
      await writeApp({
        "ArchiveScreen.swift": `import SwiftUI

struct ArchiveScreen: View {
    var body: some View {
        VStack {
            Text("Nothing archived")
            SettingsView()
        }
        .navigationTitle("Old notes")
    }
}
`,
      }),
    );
    const archive = placing.views.find((view) => view.name === "ArchiveScreen");
    expect([...(archive?.texts.exact ?? [])].sort()).toEqual(["nothing archived", "old notes"]);
  });

  it("doesn't take a tab view placing the screens as theirs", async () => {
    const tabs = await readCode(
      await writeApp({
        "NotesApp.swift":
          "import SwiftUI\n\n@main\nstruct NotesApp: App {\n    var body: some Scene {\n        WindowGroup { RootView() }\n    }\n}\n",
        "RootView.swift": `import SwiftUI

struct RootView: View {
    var body: some View {
        TabView {
            HomeScreen().tabItem { Label("Notes", systemImage: "note.text") }
            SettingsView().tabItem { Label("Settings", systemImage: "gear") }
        }
    }
}
`,
      }),
    );
    const settings = screen("settings", {
      name: "Settings",
      tappables: [tappable("switch:sync-cloud", "Sync with your other devices")],
    });
    expect(viewOf([settings], tabs)).toEqual(["SettingsView"]);
    const root = tabs.views.find((view) => view.name === "RootView");
    expect([...(root?.texts.exact ?? [])].sort()).toEqual(["gear", "note.text", "notes", "settings"]);
  });
});
