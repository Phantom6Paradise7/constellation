import type { ScreenElement } from "@codual/constellation-runner";
import { describe, expect, it } from "vitest";
import { screenFingerprint, screenName } from "../src/fingerprint.js";

const element = (role: string, label?: string, children: ScreenElement[] = []): ScreenElement => ({
  role,
  ...(label === undefined ? {} : { label }),
  frame: [0, 0, 10, 10],
  children,
});
const app = (...children: ScreenElement[]) => [element("application", "Notes", children)];
const row = (text: string) => element("cell", undefined, [element("text", text)]);

describe("screenFingerprint", () => {
  it("is the same when only the text and numbers on screen change", () => {
    const before = app(element("text", "3 notes"), element("button", "Page 1"), row("Milk"));
    const after = app(element("text", "Welcome back"), element("button", "Page 12"), row("Bread"));
    expect(screenFingerprint(after)).toBe(screenFingerprint(before));
  });

  it("counts repeated rows once, so a longer list is the same screen", () => {
    const short = app(element("table", undefined, [row("a"), row("b")]));
    const long = app(element("table", undefined, [row("a"), row("b"), row("c"), row("d")]));
    expect(screenFingerprint(long)).toBe(screenFingerprint(short));
  });

  it("counts a repeated part once wherever it sits in the list", () => {
    const together = app(element("button", "Add"), element("button", "Add"), element("text", "x"));
    const apart = app(element("button", "Add"), element("text", "y"), element("button", "Add"));
    expect(screenFingerprint(apart)).toBe(screenFingerprint(together));
  });

  it("ignores labels that carry content: dates, long text and anything inside a row", () => {
    const today = app(
      element("button", "Nov 29"),
      element("button", "Ann wrote a long message here"),
      element("cell", undefined, [element("button", "Ann")]),
    );
    const later = app(
      element("button", "Dec 3"),
      element("button", "Bo sent another long message"),
      element("cell", undefined, [element("button", "Bo")]),
    );
    expect(screenFingerprint(later)).toBe(screenFingerprint(today));
  });

  it("tells screens apart by their controls", () => {
    expect(screenFingerprint(app(element("button", "Join")))).not.toBe(
      screenFingerprint(app(element("button", "Create"))),
    );
  });
});

describe("screenName", () => {
  it("prefers the navigation bar's title, then the first short text", () => {
    expect(screenName(app(element("text", "Hello"), element("navigationBar", "Settings")), "x")).toBe(
      "Settings",
    );
    expect(screenName(app(element("text", "x".repeat(41)), element("text", "Tables")), "x")).toBe("Tables");
    expect(screenName(app(), "Screen 1")).toBe("Screen 1");
  });
});
