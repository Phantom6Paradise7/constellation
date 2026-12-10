import { describe, expect, it } from "vitest";
import { parseMap, serializeMap } from "../src/index.js";
import { homeAndSettings, image, link, map, screen } from "./helpers/maps.js";

const reversed = <T>(items: readonly T[]) => [...items].reverse();

describe("serializeMap and parseMap", () => {
  it("reads back the map it wrote", () => {
    const written = homeAndSettings();
    expect(parseMap(serializeMap(written))).toEqual(written);
  });

  it("writes the same bytes again after reading its own file", () => {
    const text = serializeMap(homeAndSettings());
    expect(serializeMap(parseMap(text))).toBe(text);
  });

  it("writes the same bytes whatever order the screens, states and links came in", () => {
    const written = homeAndSettings();
    const shuffled = {
      ...written,
      screens: reversed(written.screens).map((each) => ({ ...each, states: reversed(each.states) })),
      links: reversed(written.links),
    };
    expect(serializeMap(shuffled)).toBe(serializeMap(written));
  });

  it("writes object keys in sorted order", () => {
    const { links, screens, app, version } = homeAndSettings();
    const text = serializeMap({ links, screens, app, version });
    expect(Object.keys(JSON.parse(text))).toEqual(["app", "links", "screens", "version"]);
    expect(text.indexOf('"confirmed"')).toBeLessThan(text.indexOf('"from"'));
  });

  it("sorts screens by id and links by where they start, end and what triggers them", () => {
    const written = map(
      [screen("c"), screen("b"), screen("a")],
      [
        link("b", "a", { trigger: "Tap Z" }),
        link("b", "a", { trigger: "Tap A" }),
        link("a", "c", { trigger: "Tap A" }),
        link("a", "b"),
      ],
    );
    const read = parseMap(serializeMap(written));
    expect(read.screens.map((each) => each.id)).toEqual(["a", "b", "c"]);
    expect(read.links.map((each) => `${each.from}>${each.to} ${each.trigger}`)).toEqual([
      "a>b Tap b",
      "a>c Tap A",
      "b>a Tap A",
      "b>a Tap Z",
    ]);
  });

  it("keeps each screen's view controller, and reads a version 4 map without them", () => {
    const written = map([
      screen("home", {
        controller: { kind: "viewController", module: "Notes", name: "NotesListViewController" },
      }),
      screen("menu", { controller: { kind: "unresolved", rawName: "_TtGC5Notes4Menu_" } }),
      screen("note", { controller: { kind: "swiftUIView", module: "Notes", name: "NoteView" } }),
    ]);
    expect(parseMap(serializeMap(written))).toEqual(written);
    expect(parseMap(JSON.stringify({ ...map([screen("home")]), version: 4 })).screens).toEqual([
      screen("home"),
    ]);
  });

  it("reads a map written before tappables were kept as having none tried yet", () => {
    const { tappables: _, ...original } = screen("home");
    const read = parseMap(JSON.stringify({ ...map([]), screens: [original] }));
    expect(read.screens).toEqual([screen("home")]);
  });

  it("keeps each screen's tappables with their states, sorted by key", () => {
    const tappables = [
      { key: "button:settings", name: "Settings", state: "tried" as const, action: "tap" as const },
      { key: "button:delete", name: "Delete", state: "skipped-risky" as const, action: "tap" as const },
      { key: "textField:code", name: "Code", state: "untried" as const, action: "type" as const },
    ];
    const [read] = parseMap(serializeMap(map([screen("home", { tappables })]))).screens;
    expect(read?.tappables).toEqual([tappables[1], tappables[0], tappables[2]]);
  });

  it("sorts states by kind, then key, then image", () => {
    const states = [
      { kind: "other" as const, key: "b", image: image("b"), seenAt: "2026-11-28T10:00:00.000Z" },
      { kind: "other" as const, key: "a", image: image("d"), seenAt: "2026-11-28T10:00:02.000Z" },
      { kind: "other" as const, key: "a", image: image("a"), seenAt: "2026-11-28T10:00:02.000Z" },
      { kind: "error" as const, key: "c", image: image("c"), seenAt: "2026-11-28T10:00:00.000Z" },
    ];
    const [read] = parseMap(serializeMap(map([screen("home", { states })]))).screens;
    expect(read?.states).toEqual([states[3], states[2], states[1], states[0]]);
  });

  it("ends the file with a newline", () => {
    expect(serializeMap(homeAndSettings()).endsWith("}\n")).toBe(true);
  });
});

describe("parseMap", () => {
  const parseObject = (value: unknown) => () => parseMap(JSON.stringify(value));

  it("refuses text that isn't JSON", () => {
    expect(() => parseMap("{")).toThrow(SyntaxError);
  });

  it("refuses a link to a screen that isn't in the map", () => {
    expect(parseObject(map([screen("home")], [link("home", "missing")]))).toThrow(
      /missing, which isn't in the map/,
    );
  });

  it("refuses a link from a screen that isn't in the map", () => {
    expect(parseObject(map([screen("home")], [link("missing", "home")]))).toThrow(
      /missing, which isn't in the map/,
    );
  });

  it("refuses a screen id that appears twice", () => {
    expect(parseObject(map([screen("home"), screen("home")]))).toThrow(/Screen home appears twice/);
  });

  it("refuses the same link twice", () => {
    const links = [link("home", "settings"), link("home", "settings", { kind: "sheet" })];
    expect(parseObject(map([screen("home"), screen("settings")], links))).toThrow(/appears twice/);
  });

  it("accepts two links between the same screens with different triggers", () => {
    const links = [link("home", "settings"), link("home", "settings", { trigger: "Swipe left" })];
    expect(parseObject(map([screen("home"), screen("settings")], links))).not.toThrow();
  });

  it("refuses an image that isn't a content-addressed .webp", () => {
    const states = [
      { kind: "default" as const, key: "", image: "images/home.png", seenAt: "2026-11-28T10:00:00.000Z" },
    ];
    expect(parseObject(map([screen("home", { states })]))).toThrow(/images\/<sha-256>\.webp/);
  });

  it("refuses a screen that lists an element twice", () => {
    const twice = [
      { key: "button:join", name: "Join", state: "untried" as const, action: "tap" as const },
      { key: "button:join", name: "Join", state: "tried" as const, action: "tap" as const },
    ];
    expect(parseObject(map([screen("home", { tappables: twice })]))).toThrow(/lists an element twice/);
  });

  it("refuses a screen with no states", () => {
    expect(parseObject(map([screen("home", { states: [] })]))).toThrow();
  });

  it.each(["/Users/me/app/Home.tsx", "C:/app/Home.tsx", "../Home.tsx", "src\\Home.tsx"])(
    "refuses the source file %s",
    (file) => {
      expect(parseObject(map([screen("home", { source: { file, line: 1 } })]))).toThrow(/inside the project/);
    },
  );

  it("reads a version 1 map, its states keyed by nothing and its elements tapped", () => {
    const states = [
      { kind: "default", image: image("a"), seenAt: "2026-11-28T10:00:00.000Z" },
      { kind: "loading", image: image("b"), seenAt: "2026-11-28T10:00:01.000Z" },
    ];
    const tappables = [{ key: "button:join", name: "Join", state: "untried" }];
    const old = { ...map([]), version: 1, screens: [{ ...screen("home"), states, tappables }] };
    const read = parseMap(JSON.stringify(old));
    expect(read.version).toBe(1);
    expect(read.screens[0]?.tappables[0]?.action).toBe("tap");
    expect(read.screens[0]?.states.map((state) => state.key)).toEqual(["", ""]);
  });

  it("reads a version 2 map as written", () => {
    const old = { ...homeAndSettings(), version: 2 };
    expect(parseMap(JSON.stringify(old))).toEqual(old);
  });

  it("reads a version 3 map, written before the code check, as written", () => {
    const old = homeAndSettings();
    expect(old.version).toBe(3);
    expect(parseMap(JSON.stringify(old))).toEqual(old);
  });

  it("writes the unreached views and how each opens in the same order whatever order they came in", () => {
    const opener = (line: number) => ({
      view: "Home",
      opening: "push" as const,
      source: { file: "Home.swift", line },
    });
    const view = (name: string) => ({
      view: name,
      source: { file: `${name}.swift`, line: 3 },
      openedFrom: [opener(9), opener(4)],
    });
    const written = { ...map([]), code: { views: 3, unreached: [view("B"), view("A")] } };
    const read = parseMap(serializeMap(written));
    expect(read.code?.unreached.map((each) => each.view)).toEqual(["A", "B"]);
    expect(read.code?.unreached[0]?.openedFrom.map((each) => each.source.line)).toEqual([4, 9]);
  });

  it("refuses an unknown version", () => {
    expect(parseObject({ ...map([]), version: 6 })).toThrow();
  });

  it("refuses unknown fields", () => {
    expect(parseObject({ ...map([]), extra: true })).toThrow();
  });
});
