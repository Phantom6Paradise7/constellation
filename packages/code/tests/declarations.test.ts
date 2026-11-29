import { describe, expect, it } from "vitest";
import { declarationEnd } from "../src/declarations.js";

describe("declarationEnd", () => {
  it("ends at the brace closing the declaration's body, not counting braces in strings and comments", () => {
    const code =
      'struct Home: View {\n  let a = "}"\n  // }\n  var body: some View { Text("{") }\n}\nstruct Row {}\n';
    expect(declarationEnd(code, 1)).toBe(5);
  });

  it("is undefined for a body that never closes", () => {
    expect(declarationEnd("struct Home: View {\n  var body: some View {\n", 1)).toBeUndefined();
  });
});
