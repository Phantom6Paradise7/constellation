import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** A small SwiftUI notes app: a home screen opening settings, a compose sheet and an archive; settings opens about. */
export const NOTES_APP: Readonly<Record<string, string>> = {
  "NotesApp.swift": `import SwiftUI

@main
struct NotesApp: App {
    var body: some Scene {
        WindowGroup { HomeScreen() }
    }
}
`,
  "HomeScreen.swift": `import SwiftUI

struct HomeScreen: View {
    @State private var showingSettings = false
    @State private var composing: ComposeSheet.Mode?
    @State private var confirming = false

    var body: some View {
        NavigationStack {
            List {
                Button("New note") { composing = .create }
                    .accessibilityIdentifier("action-\\(Kind.new.rawValue)")
                NavigationLink(destination: ArchiveScreen()) { Text("Archive") }
            }
            .navigationTitle("Notes")
            .toolbar {
                Button("Settings") { showingSettings = true }
                    .accessibilityIdentifier("home-settings")
            }
            .sheet(isPresented: $showingSettings) { SettingsView() }
            .sheet(item: $composing) { mode in ComposeSheet(mode: mode) }
            .alert("Delete this note?", isPresented: $confirming) {
                Button("Delete", role: .destructive) {}
                Button("Cancel", role: .cancel) {}
            }
        }
    }
}
`,
  "ComposeSheet.swift": `import SwiftUI

struct ComposeSheet: View {
    enum Mode: String, Identifiable {
        case create, edit
        var id: String { rawValue }
    }

    let mode: Mode
    @State private var text = ""

    var body: some View {
        VStack {
            Text(title).font(.title)
            TextField("Write something", text: $text)
                .accessibilityIdentifier("note-field")
            Button("Save") {}
        }
    }

    // A title the code works out, so only its literals say which screen this is.
    private var title: String { mode == .create ? "New note" : "Edit note" }
}
`,
  "SettingsView.swift": `import SwiftUI

struct SettingsView: View {
    @State private var sync = false

    var body: some View {
        NavigationStack {
            Form {
                Toggle("Sync with your other devices", isOn: $sync)
                    .accessibilityIdentifier("sync-\\(Provider.cloud.rawValue)")
                NavigationLink(destination: AboutScreen()) { Text("About") }
            }
            .navigationTitle("Settings")
        }
    }
}
`,
  "ArchiveScreen.swift": `import SwiftUI

struct ArchiveScreen: View {
    var body: some View {
        List { Text("Nothing archived") }
            .navigationTitle("Old notes")
    }
}
`,
  "AboutScreen.swift": `import SwiftUI

struct AboutScreen: View {
    var body: some View {
        ScrollView {
            VStack {
                Text("Made with care")
                Link("Website", destination: URL(string: "https://example.com")!)
            }
        }
        .navigationTitle("About")
    }
}
`,
};

/** Writes the app's files, changed by `overrides` (`null` leaves a file out), to a new folder, and returns it. */
export async function writeApp(overrides: Readonly<Record<string, string | null>> = {}): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-code-"));
  for (const [file, text] of Object.entries({ ...NOTES_APP, ...overrides })) {
    if (text !== null) await writeFile(path.join(folder, file), text);
  }
  return folder;
}
