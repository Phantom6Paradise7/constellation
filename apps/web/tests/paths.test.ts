import type { ConstellationMap } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { link, map, screen } from "../../../packages/core/tests/helpers/maps.js";
import { startScreen } from "../src/map-facts.js";
import { indexMap } from "../src/map-index.js";
import { MAX_PATHS, mapPaths, pathSummary, pathTitle } from "../src/paths.js";
import { sampleMap } from "./helpers/maps.js";

const pathsOf = (given: ConstellationMap) => mapPaths(indexMap(given), startScreen(given));
const ids = (given: ConstellationMap) =>
  pathsOf(given).paths.map((path) => path.screens.map((each) => each.id).join(">"));
/** Screens seen one second apart in the order given, so the first is the start screen. */
const screens = (...names: string[]) =>
  names.map((name, index) =>
    screen(name, {
      states: [
        {
          kind: "default",
          key: "",
          image: `images/${"a".repeat(64)}.webp`,
          seenAt: `2026-11-28T10:00:${String(index).padStart(2, "0")}.000Z`,
        },
      ],
    }),
  );

describe("mapPaths", () => {
  it("goes from the start screen through each screen under it to where that branch ends, shortest first", () => {
    expect(ids(sampleMap())).toEqual(["home>settings", "home>list>detail"]);
  });

  it("keeps the links between the screens and names each path in order", () => {
    const [first, second] = pathsOf(sampleMap()).paths;
    expect(first?.number).toBe("01");
    expect(second?.links.map((each) => each.trigger)).toEqual([
      "Tap Show the full list of saved items",
      "Tap First item",
    ]);
  });

  it("ends a path at a link back to the start or to a screen already on the way, so cycles end", () => {
    const looping = map(screens("home", "a", "b"), [
      link("home", "a"),
      link("a", "b"),
      link("b", "a"),
      link("b", "home"),
    ]);
    expect(ids(looping)).toEqual(["home>a>b"]);
  });

  it("takes the shortest way to each end of a branch, once", () => {
    const branching = map(screens("home", "a", "b", "c"), [
      link("home", "a"),
      link("home", "a", { trigger: "Swipe to a" }),
      link("a", "b"),
      link("a", "c"),
      link("c", "b"),
    ]);
    expect(ids(branching)).toEqual(["home>a>b", "home>a>c"]);
  });

  it("finds one shortest path to an end that two branches share", () => {
    const sharing = map(screens("home", "a", "b", "end"), [
      link("home", "a"),
      link("home", "b"),
      link("a", "end"),
      link("b", "end"),
    ]);
    expect(ids(sharing)).toEqual(["home>a>end"]);
  });

  it("ends a path at a sheet", () => {
    const withSheet = map(screens("home", "a", "sheet", "beyond"), [
      link("home", "a"),
      link("a", "sheet", { kind: "sheet" }),
      link("sheet", "beyond"),
    ]);
    expect(ids(withSheet)).toEqual(["home>a>sheet"]);
  });

  it("finds the paths of a large map with overlapping branches in one walk", () => {
    const branches = Array.from({ length: 3000 }, (_, index) => `branch${index}`);
    const chain = Array.from({ length: 3000 }, (_, index) => `step${index}`);
    const links = [
      ...branches.map((branch) => link("home", branch)),
      ...branches.map((branch) => link(branch, "step0")),
      ...chain.slice(1).map((step, index) => link(chain[index]!, step)),
      ...branches.map((branch, index) => link(branch, `end${index}`)),
    ];
    const ends = branches.map((_, index) => `end${index}`);
    const large = map(screens("home", ...branches, ...chain, ...ends), links);
    const startedAt = performance.now();
    const { paths, total } = pathsOf(large);
    expect(performance.now() - startedAt).toBeLessThan(1000);
    expect(total).toBe(ends.length + 1);
    expect(paths).toHaveLength(MAX_PATHS);
    expect(paths[0]?.screens).toHaveLength(3);
  });

  it("keeps a path's id when the map gains a shorter path that's listed before it", () => {
    const before = pathsOf(map(screens("home", "a", "b"), [link("home", "a"), link("a", "b")])).paths[0];
    const after = pathsOf(
      map(screens("home", "a", "b", "c"), [link("home", "a"), link("a", "b"), link("home", "c")]),
    ).paths.find((path) => path.screens.length === 3);
    expect(after?.id).toBe(before?.id);
  });

  it("leads on past a screen a sheet opens when another link reaches it too, wherever that link starts", () => {
    const both = map(screens("home", "a", "b", "c", "end"), [
      link("home", "a"),
      link("home", "b"),
      link("a", "c", { kind: "sheet" }),
      link("b", "c", { kind: "push" }),
      link("c", "end"),
    ]);
    expect(ids(both)).toEqual(["home>a>c>end"]);
  });

  it("doesn't follow a link back as a step forward", () => {
    const backward = map(screens("home", "a", "b"), [link("home", "a"), link("a", "b", { kind: "back" })]);
    expect(ids(backward)).toEqual(["home>a"]);
  });

  it("follows a link that isn't a sheet where a sheet reaches the same screen", () => {
    const both = map(screens("home", "a", "b"), [
      link("home", "a", { kind: "sheet", trigger: "Tap A" }),
      link("home", "a", { kind: "push", trigger: "Tap Z" }),
      link("a", "b"),
    ]);
    expect(ids(both)).toEqual(["home>a>b"]);
  });

  it(`lists at most ${MAX_PATHS} and says how many there are`, () => {
    const names = Array.from({ length: 25 }, (_, index) => `screen${index}`);
    const wide = map(
      screens("home", ...names),
      names.map((name) => link("home", name)),
    );
    const { paths, total } = pathsOf(wide);
    expect(total).toBe(25);
    expect(paths).toHaveLength(MAX_PATHS);
    expect(paths.at(-1)?.number).toBe("20");
  });

  it("finds none without a start screen or anything after it", () => {
    expect(pathsOf(map([]))).toEqual({ paths: [], total: 0 });
    expect(pathsOf(map(screens("home")))).toEqual({ paths: [], total: 0 });
  });
});

describe("pathTitle and pathSummary", () => {
  it("names the ends and says what lies between", () => {
    const [short, long] = pathsOf(sampleMap()).paths;
    expect(pathTitle(long!)).toBe("Home to Detail");
    expect(pathSummary(long!)).toBe("Passes through List.");
    expect(pathSummary(short!)).toBe("One step, with no screens in between.");
  });
});
