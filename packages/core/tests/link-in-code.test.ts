import { describe, expect, it } from "vitest";
import { linkInCode, type Screen } from "../src/index.js";
import { link, screen } from "./helpers/maps.js";

const drawn = (id: string, line: number): Screen =>
  screen(id, { view: `View${line}`, source: { file: "App.swift", line } });

describe("linkInCode", () => {
  const byId = new Map([drawn("a", 1), drawn("b", 9), screen("c")].map((each) => [each.id, each]));

  it("calls a link between two views found with its line, and not found without one", () => {
    expect(linkInCode(link("a", "b", { source: { file: "App.swift", line: 4 } }), byId)).toBe("found");
    expect(linkInCode(link("a", "b"), byId)).toBe("not found");
  });

  it("can't check a way back, an end with no view, or a link the code opens on several lines", () => {
    expect(linkInCode(link("a", "b", { kind: "back" }), byId)).toBe("not checkable");
    expect(linkInCode(link("a", "c"), byId)).toBe("not checkable");
    expect(linkInCode(link("a", "b", { codeAmbiguous: true }), byId)).toBe("not checkable");
  });
});
