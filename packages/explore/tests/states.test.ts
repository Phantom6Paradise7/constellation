import type { ScreenState } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { isOverlay, overlayKey } from "../src/overlay.js";
import {
  MAX_STATES,
  markTriedOnOverlay,
  needsState,
  overlayTappables,
  readContent,
  stateKind,
  withOverlayTappables,
  withState,
} from "../src/states.js";
import { element } from "./helpers/elements.js";
import { recorded } from "./helpers/recorded.js";

const image = (digit: string) => `images/${digit.repeat(64)}.webp`;
const state = (kind: ScreenState["kind"], key: string, digit: string): ScreenState => ({
  kind,
  key,
  image: image(digit),
  seenAt: "2026-11-29T10:00:00.000Z",
});

const key = (name: Parameters<typeof recorded>[0]) => readContent(recorded(name)).key;

describe("readContent on a real app", () => {
  it("tells apart an empty list and a list with items", () => {
    expect(readContent(recorded("tables-empty"))).toEqual({ key: "", hasItems: false });
    expect(readContent(recorded("tables-one-group"))).toEqual({ key: "list items", hasItems: true });
    expect(key("tables-two-groups")).toBe("list items");
  });

  it("tells apart the app's status lines, but not a code made of digits", () => {
    expect(key("game-dealing")).toBe('status "Dealing"');
    expect(key("game-draw")).toBe('status "Draw from the deck or the discard pile"');
    expect(key("table-open")).toBe("");
  });
});

describe("stateKind", () => {
  const empty = { key: "", hasItems: false };
  it("is the default for a screen's first state, and empty without items once the screen has shown some", () => {
    expect(stateKind(empty, { isFirstState: true, hasShownItems: true })).toBe("default");
    expect(stateKind(empty, { isFirstState: false, hasShownItems: true })).toBe("empty");
    expect(stateKind(empty, { isFirstState: false, hasShownItems: false })).toBe("other");
    expect(
      stateKind({ key: "list items", hasItems: true }, { isFirstState: false, hasShownItems: true }),
    ).toBe("other");
  });
});

describe("withState", () => {
  it("keeps a menu an overlay", () => {
    const states = withState(
      [state("default", "list items", "a")],
      state("overlay", "menu: Copy code, Leave table", "b"),
    );
    expect(states.map((each) => each.kind)).toEqual(["default", "overlay"]);
  });

  it("adds no state with a key or a picture already kept", () => {
    const first = [state("default", "", "a")];
    expect(withState(first, state("other", "", "b"))).toEqual(first);
    expect(withState(first, state("other", 'status "Draw"', "a"))).toEqual(first);
  });

  it(`keeps at most ${MAX_STATES} states, and asks for no screenshot past that`, () => {
    const full = [...Array(MAX_STATES).keys()].map((index) =>
      state("other", `status "${index}"`, `${index}`),
    );
    const other = (key: string) => ({ kind: "other" as const, key });
    expect(needsState(full, other('status "new"'))).toBe(false);
    expect(withState(full, state("other", 'status "new"', "f"))).toHaveLength(MAX_STATES);
    expect(needsState(full.slice(1), other('status "0"'))).toBe(true);
    expect(needsState(full.slice(1), other('status "1"'))).toBe(false);
  });

  it("still keeps an overlay seen after that, with what it offers", () => {
    const full = [...Array(MAX_STATES).keys()].map((index) =>
      state("other", `status "${index}"`, `${index}`),
    );
    const menu = recorded("menu");
    expect(needsState(full, { kind: "overlay", key: overlayKey(menu) })).toBe(true);
    const states = withOverlayTappables(
      withState(full, state("overlay", overlayKey(menu), "f")),
      overlayKey(menu),
      menu,
    );
    expect(overlayTappables(states, overlayKey(menu))).toHaveLength(2);
  });
});

describe("an overlay's tappables", () => {
  it("stay with the overlay's state, and are marked tried there", () => {
    const menu = recorded("menu");
    const states = [state("default", "", "a"), state("overlay", overlayKey(menu), "b")];
    const offered = withOverlayTappables(states, overlayKey(menu), menu);
    expect(offered[0]?.tappables).toBeUndefined();
    expect(overlayTappables(offered, overlayKey(menu)).map(({ name, state }) => [name, state])).toEqual([
      ["Copy code", "untried"],
      ["Leave table", "skipped-risky"],
    ]);
    const tried = markTriedOnOverlay(offered, overlayKey(menu), "button:doc.on.doc");
    expect(overlayTappables(tried, overlayKey(menu))[0]?.state).toBe("tried");
  });
});

describe("isOverlay on a real app", () => {
  it("is a menu floating over the screen", () => {
    expect(isOverlay(recorded("menu"))).toBe(true);
    expect(overlayKey(recorded("menu"))).toBe("menu: Copy code, Leave table");
  });

  it("keys a menu with its numbers read as the same", () => {
    const menu = (count: string) => [element("button", `Move to page ${count}`)];
    expect(overlayKey(menu("12"))).toBe(overlayKey(menu("3")));
  });

  it("isn't a narrow column of text and a button", () => {
    const welcome = [
      element("application", "App", {
        frame: [0, 0, 400, 800],
        children: [
          element("scrollView", undefined, {
            frame: [20, 0, 360, 800],
            children: [
              element("text", "Welcome", { frame: [20, 100, 200, 20] }),
              element("button", "Continue", { frame: [20, 200, 200, 40] }),
            ],
          }),
        ],
      }),
    ];
    expect(isOverlay(welcome)).toBe(false);
  });

  it.each(["tables-one-group", "join-autofill", "game-dealing", "settings", "table-open"] as const)(
    "isn't the screen %s",
    (name) => {
      expect(isOverlay(recorded(name))).toBe(false);
    },
  );
});
