import type { Link } from "@codual/constellation-core";
import type { ScreenElement } from "@codual/runner";
import { describe, expect, it } from "vitest";
import { namesFromLinks, screenFingerprint, screenName, screenSkeleton } from "../src/fingerprint.js";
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

describe("namesFromLinks", () => {
  const into = (to: string, trigger: string, kind: Link["kind"] = "push"): Link => ({
    from: "a",
    to,
    trigger,
    kind,
    confirmed: true,
  });

  it("names a screen after the most descriptive control tapped to reach it", () => {
    const names = namesFromLinks([
      into("game", "Tap Join"),
      into("game", "Tap Start playing"),
      into("game", "Swipe down"),
    ]);
    expect(names.get("game")).toBe("After tapping Start playing");
  });

  it("picks the first alphabetically of two as descriptive, whatever order the links come in", () => {
    const links = [into("game", "Tap Play now"), into("game", "Tap Deal cards")];
    expect(namesFromLinks(links).get("game")).toBe("After tapping Deal cards");
    expect(namesFromLinks([...links].reverse()).get("game")).toBe("After tapping Deal cards");
  });

  it("ignores links back, and names nothing that no tap reaches", () => {
    expect(namesFromLinks([into("game", "Tap Back to the game", "back")]).has("game")).toBe(false);
    expect(namesFromLinks([]).size).toBe(0);
  });
});

describe("screenName", () => {
  it("is the navigation bar's title, else a title-sized heading", () => {
    expect(screenName(recorded("settings"))).toBe("Settings");
    expect(screenName(recorded("tables-empty"))).toBe("Tables");
    expect(screenName(recorded("join-autofill"))).toBe("Join a table");
  });

  it("falls back to the most prominent body text, never a number, a control or a status pill", () => {
    expect(screenName(app(element("text", "Your cards", { frame: [0, 100, 200, 22] })))).toBe("Your cards");
    expect(screenName(recorded("game-dealing"))).toBeUndefined();
    expect(
      screenName(app(element("text", "42", { frame: [0, 0, 50, 60] }), element("button", "Skip"))),
    ).toBeUndefined();
    expect(screenName(app())).toBeUndefined();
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

  it("takes a heading with a number in it, but never a badge in capitals", () => {
    const languages = app(
      element("text", "Search in over 300 languages", { frame: [20, 600, 360, 120] }),
      element("text", "English", { frame: [20, 860, 100, 24] }),
      element("text", "PRIMARY", { frame: [300, 860, 100, 20] }),
      element("button", "Next"),
    );
    expect(screenName(languages)).toBe("Search in over 300 languages");
    expect(screenName(app(element("text", "設定", { frame: [20, 100, 100, 24] })))).toBe("設定");
    expect(
      screenName(
        app(
          element("text", "English", { frame: [20, 860, 100, 24] }),
          element("text", "PRIMARY", { frame: [300, 860, 100, 20] }),
        ),
      ),
    ).toBe("English");
  });

  it("keeps a heading's number out of the screen's id, so a count can't make a new screen", () => {
    const counted = (count: number) =>
      app(
        element("text", `Search in over ${count} languages`, { frame: [20, 600, 360, 120] }),
        element("button", "Next"),
      );
    expect(screenFingerprint(counted(300))).toBe(screenFingerprint(counted(301)));
  });
});
