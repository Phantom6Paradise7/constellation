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
      { kind: "class", name: "ListViewController", line: 3 },
      { kind: "struct", name: "Row", line: 4 },
      { kind: "class", name: "DetailViewController", line: 7 },
      { kind: "class", name: "CaféViewController", line: 8 },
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
    expect(typeDeclarations(text)).toEqual([{ kind: "class", name: "Factory", line: 4 }]);
  });
});
