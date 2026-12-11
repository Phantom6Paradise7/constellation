import { describe, expect, it } from "vitest";
import { typeDeclarations } from "../src/uikit/type-declarations.js";

describe("typeDeclarations", () => {
  it("reads each class and struct, after modifiers and nested ones too, with its line", () => {
    const text = `import UIKit

final class ListViewController: UITableViewController {
    struct Row { let title: String }
}

@MainActor public class DetailViewController: UIViewController {}
class CaféViewController: UIViewController {}
`;
    expect(typeDeclarations(text)).toEqual([
      { kind: "class", name: "ListViewController", swiftName: "ListViewController", line: 3 },
      { kind: "struct", name: "Row", swiftName: "Row", line: 4 },
      { kind: "class", name: "DetailViewController", swiftName: "DetailViewController", line: 7 },
      { kind: "class", name: "CaféViewController", swiftName: "CaféViewController", line: 8 },
    ]);
  });

  it("skips names in comments and strings, class members and words ending in class", () => {
    const text = `// class InComment {}
/* struct InBlock {} */
let note = "class InString"
class Factory {
    class func make() -> Factory { Factory() }
    class var shared: Factory { Factory() }
}
let subclass Thing = 1
`;
    expect(typeDeclarations(text)).toEqual([
      { kind: "class", name: "Factory", swiftName: "Factory", line: 4 },
    ]);
  });

  it("declares a class renamed with @objc(Name) under that name too, once, on its class line", () => {
    const text = `import UIKit

@objc(WMFPlacesViewController)
@MainActor @available(iOS 15, *) final class PlacesViewController: UIViewController {}

@objc(WMFMake) class func make() {}
@objc(WMFBuild) class final func build() {}
@objc( WMFReading ) public class
ReadingViewController: UIViewController {}
@objc(SameName) class SameName: UIViewController {}
`;
    expect(typeDeclarations(text)).toEqual([
      { kind: "class", name: "WMFPlacesViewController", swiftName: "PlacesViewController", line: 4 },
      { kind: "class", name: "PlacesViewController", swiftName: "PlacesViewController", line: 4 },
      { kind: "class", name: "WMFReading", swiftName: "ReadingViewController", line: 8 },
      { kind: "class", name: "ReadingViewController", swiftName: "ReadingViewController", line: 8 },
      { kind: "class", name: "SameName", swiftName: "SameName", line: 10 },
    ]);
  });

  it("says what a class hosts when its superclass is a hosting controller given one type", () => {
    const text = `final class SettingsHost: UIHostingController<Notes.SettingsView> {}
class TabsHost<
    Content: View
>: HostingController<Content> {}
class PreviewHost<Preview: View, Content: View>: UIHostingController<Content> {}
class NotesList: ListController<NoteRow> {}
`;
    expect(typeDeclarations(text)).toEqual([
      {
        kind: "class",
        name: "SettingsHost",
        swiftName: "SettingsHost",
        line: 1,
        hosts: { kind: "view", name: "SettingsView" },
      },
      { kind: "class", name: "TabsHost", swiftName: "TabsHost", line: 2, hosts: { kind: "typeParameter" } },
      { kind: "class", name: "PreviewHost", swiftName: "PreviewHost", line: 5 },
      { kind: "class", name: "NotesList", swiftName: "NotesList", line: 6 },
    ]);
  });
});
