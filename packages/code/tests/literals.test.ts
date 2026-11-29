import { describe, expect, it } from "vitest";
import { swiftLiterals } from "../src/literals.js";
import { hasText, textIndex } from "../src/texts.js";

const partsOf = (text: string) => swiftLiterals(text).map((literal) => literal.parts);

describe("swiftLiterals", () => {
  it("reads each literal with its line", () => {
    expect(swiftLiterals('Text("Notes")\n\nButton("Save") {}')).toEqual([
      { parts: ["Notes"], line: 1 },
      { parts: ["Save"], line: 3 },
    ]);
  });

  it("splits a literal at its interpolations, strings inside them included", () => {
    expect(partsOf('Text("\\(count == 1 ? "one" : "many") notes, \\(name)!")')).toEqual([
      ["", " notes, ", "!"],
    ]);
  });

  it("reads escapes as the characters they stand for", () => {
    expect(partsOf('Text("Say \\"hi\\"")')).toEqual([['Say "hi"']]);
  });

  it("skips comments and multi-line strings", () => {
    const code = '// Text("Old")\n/* Text("Gone") */\nlet note = """\nText("Inside")\n"""\nText("Kept")';
    expect(swiftLiterals(code)).toEqual([{ parts: ["Kept"], line: 6 }]);
  });

  it("skips a literal that doesn't close on its line, and reads on from the next", () => {
    expect(swiftLiterals('Text("Broken\nText("Fine")')).toEqual([{ parts: ["Fine"], line: 2 }]);
  });

  it("skips a literal too long to be a label, and reads on after it", () => {
    expect(partsOf(`Text("${"word ".repeat(100)}"); Text("Kept")`)).toEqual([["Kept"]]);
  });

  it("skips what nested comments hold", () => {
    expect(partsOf('/* outer /* inner */ Text("Ghost") */ Text("Kept")')).toEqual([["Kept"]]);
  });

  it("skips a literal nested too deep in interpolations, without running out of stack", () => {
    const deep = `${'"\\('.repeat(10_000)}${")".repeat(10_000)}"`;
    expect(partsOf(`${deep}\nText("Kept")`)).toEqual([["Kept"]]);
  });
});

describe("hasText", () => {
  const index = textIndex([["Your notes"], ["hand-size-", ""], ["", ""], ["item ", " of ", ""]]);

  it("finds a literal whatever its case and spacing", () => {
    expect(hasText(index, "  your   NOTES ")).toBe(true);
  });

  it("fills each gap of an interpolated literal with at least one character", () => {
    expect(hasText(index, "hand-size-10")).toBe(true);
    expect(hasText(index, "item 2 of 5")).toBe(true);
    expect(hasText(index, "hand-size-")).toBe(false);
    expect(hasText(index, "item  of 5")).toBe(false);
  });

  it("never matches anything with a literal that is only interpolations", () => {
    expect(hasText(index, "Settings")).toBe(false);
  });
});
