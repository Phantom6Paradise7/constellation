import type { ScreenElement } from "@codual/constellation-runner";
import { describe, expect, it } from "vitest";
import { screenFingerprint, screenName, screenSkeleton } from "../src/fingerprint.js";
import { element } from "./helpers/elements.js";
import { recorded } from "./helpers/recorded.js";

const app = (...children: ScreenElement[]) => [
  element("application", "Notes", { frame: [0, 0, 400, 800], children }),
];
const heading = (label: string) => element("text", label, { frame: [20, 100, 200, 34] });

describe("screenFingerprint on a real app", () => {
  it("is one screen when only the status line changes", () => {
    expect(screenFingerprint(recorded("game-draw"))).toBe(screenFingerprint(recorded("game-dealing")));
  });

  it("is one screen when an AutoFill tooltip floats over it", () => {
    expect(screenFingerprint(recorded("join-autofill"))).toBe(screenFingerprint(recorded("join")));
  });

  it("is one screen whatever its list holds", () => {
    const empty = screenFingerprint(recorded("tables-empty"));
    expect(screenFingerprint(recorded("tables-one-group"))).toBe(empty);
    expect(screenFingerprint(recorded("tables-two-groups"))).toBe(empty);
  });

  it("knows a titled screen by its controls' ids, not labels that change with its state", () => {
    const sheet = (button: string) =>
      app(
        heading("Your table is open"),
        element("button", button),
        element("button", "Start playing", { id: "sheet-primary" }),
      );
    expect(screenFingerprint(sheet("Copied"))).toBe(screenFingerprint(sheet("Copy code")));
  });

  it("reads a title's numbers as the same, so Order 12 and Order 345 are one screen", () => {
    const order = (title: string) => app(element("navigationBar", title, { frame: [0, 40, 400, 50] }));
    expect(screenFingerprint(order("Order 345"))).toBe(screenFingerprint(order("Order 12")));
  });

  it("merges same-titled pages whose controls have no ids, since only ids tell them apart", () => {
    const page = (button: string) => app(heading("Help"), element("button", button));
    expect(screenFingerprint(page("Contact us"))).toBe(screenFingerprint(page("Read the guide")));
  });

  it("tells apart the sheets that share their controls but not their title", () => {
    const sheets = ["join", "create-table", "table-open", "settings"] as const;
    const ids = sheets.map((name) => screenFingerprint(recorded(name)));
    expect(new Set(ids).size).toBe(sheets.length);
  });
});

describe("screenSkeleton", () => {
  it("is the title, the bar's buttons and the screen's own controls", () => {
    expect(screenSkeleton(recorded("settings"))).toMatchObject({
      title: "Settings",
      bars: ["button:Done"],
    });
    expect(screenSkeleton(recorded("tables-two-groups"))).toEqual({
      title: "Tables",
      bars: [],
      controls: ["button:action-create-a-table", "button:action-join-a-table", "button:home-settings"],
    });
  });

  it("leaves out the back button, whose label names the screen before", () => {
    const bar = element("navigationBar", "Detail", {
      frame: [0, 40, 400, 50],
      children: [element("button", "Notes", { frame: [8, 50, 60, 30] })],
    });
    expect(screenSkeleton(app(bar)).bars).toEqual([]);
  });

  it("ignores counts, long labels and anything in a list item", () => {
    const before = app(
      element("button", "Page 1"),
      element("cell", undefined, { children: [element("button", "Ann")] }),
    );
    const after = app(element("button", "Page 12"), element("button", "Ann wrote a long message here"));
    expect(screenSkeleton(after)).toEqual(screenSkeleton(before));
  });

  it("tells screens apart by their controls", () => {
    expect(screenFingerprint(app(element("button", "Join")))).not.toBe(
      screenFingerprint(app(element("button", "Create"))),
    );
  });
});

describe("screenName", () => {
  it("is the navigation bar's title, else a title-sized heading", () => {
    expect(screenName(recorded("settings"))).toBe("Settings");
    expect(screenName(recorded("tables-empty"))).toBe("Tables");
    expect(screenName(recorded("join-autofill"))).toBe("Join a table");
  });

  it("falls back to the most prominent words, then the first control, never a number", () => {
    expect(screenName(recorded("game-dealing"))).toBe("Dealing");
    expect(screenName(app(element("text", "42", { frame: [0, 0, 50, 60] }), element("button", "Skip")))).toBe(
      "Skip",
    );
    expect(screenName(app())).toBe("Untitled screen");
  });

  it("never takes a title from a list item", () => {
    const named = (person: string) =>
      app(
        element("cell", undefined, { children: [element("text", person, { frame: [20, 100, 200, 34] })] }),
        element("button", "Add"),
      );
    expect(screenFingerprint(named("Bob"))).toBe(screenFingerprint(named("Alice")));
  });

  it("prefers a heading to a taller line of digits", () => {
    expect(
      screenName(app(element("text", "363ZQM", { frame: [0, 0, 300, 90] }), heading("Your table"))),
    ).toBe("Your table");
  });
});
