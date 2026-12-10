import type { Link } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { link, map, screen } from "../../core/tests/helpers/maps.js";
import { codeLinks } from "../src/code-app.js";
import type { CodeApp, CodeLink, CodeView } from "../src/index.js";
import { matchLinks, matchScreens } from "../src/index.js";
import { textIndex } from "../src/texts.js";

const view = (name: string, texts: string[]): CodeView => ({
  id: name,
  name,
  source: { file: `${name}.swift`, line: 1 },
  texts: textIndex(texts.map((text) => [text])),
});

const opening = (line: number, texts: string[] = []): CodeLink => ({
  from: "HomeScreen",
  to: "DetailScreen",
  opening: "push",
  source: { file: "HomeScreen.swift", line },
  texts: textIndex(texts.map((text) => [text])),
});

/** Home opens Detail on two lines; which one a link follows depends on the label tapped. */
const codeWith = (links: CodeLink[]): CodeApp => ({
  views: [view("HomeScreen", ["Home", "home-id"]), view("DetailScreen", ["Detail", "detail-id"])],
  links,
  starts: [],
  names: new Map(),
  skippedLinks: 0,
  declarations: new Map(),
});

/** Home and Detail, each sure of its view by an id only it gives. */
const explored = (links: Link[]) =>
  map(
    [
      screen("home", {
        name: "Home",
        tappables: [{ key: "button:home-id", name: "x", state: "tried", action: "tap" }],
      }),
      screen("detail", {
        name: "Detail",
        tappables: [{ key: "button:detail-id", name: "y", state: "tried", action: "tap" }],
      }),
    ],
    links,
  );

const linesOf = (code: CodeApp, links: Link[]) => {
  const runtime = explored(links);
  const found = matchLinks(runtime.links, matchScreens(runtime, code), code);
  return runtime.links.map((each) => {
    const opening = found.get(each);
    return opening === "ambiguous" ? opening : opening?.source.line;
  });
};

const lineOf = (code: CodeApp, runtime: Link) => linesOf(code, [runtime])[0];

describe("matchLinks", () => {
  it("takes the line with the tapped label on it", () => {
    expect(
      lineOf(
        codeWith([opening(10, ["Open"]), opening(20, ["More"])]),
        link("home", "detail", { trigger: "Tap More" }),
      ),
    ).toBe(20);
  });

  it("takes the only line when the label is written elsewhere", () => {
    expect(lineOf(codeWith([opening(10)]), link("home", "detail", { trigger: "Tap More" }))).toBe(10);
  });

  it("calls the link ambiguous when the code opens the view twice and neither line has the label", () => {
    expect(
      lineOf(codeWith([opening(10), opening(20)]), link("home", "detail", { trigger: "Tap More" })),
    ).toBe("ambiguous");
  });

  it("calls the link ambiguous when two lines have the tapped label", () => {
    const twice = codeWith([opening(10, ["Open"]), opening(20, ["Open"])]);
    expect(lineOf(twice, link("home", "detail", { trigger: "Tap Open" }))).toBe("ambiguous");
  });

  it("needs the label when several links from the screen lead to that view", () => {
    const links = [
      link("home", "detail", { trigger: "Tap Open" }),
      link("home", "detail", { trigger: "Tap More" }),
    ];
    expect(linesOf(codeWith([opening(10)]), links)).toEqual(["ambiguous", "ambiguous"]);
    expect(linesOf(codeWith([opening(10, ["More"])]), links)).toEqual(["ambiguous", 10]);
  });

  it("gives a way back no line", () => {
    expect(lineOf(codeWith([opening(10)]), link("home", "detail", { kind: "back" }))).toBeUndefined();
  });
});

describe("codeLinks", () => {
  it("leaves out a link opened in a way Constellation doesn't know, keeping the rest", () => {
    const scanned = [
      { from: "A", to: "B", opening: "sheet", file: "A.swift", line: 3 },
      { from: "A", to: "C", opening: "carousel", file: "A.swift", line: 4 },
    ];
    expect(codeLinks(scanned, new Map()).map((each) => each.to)).toEqual(["B"]);
  });
});
