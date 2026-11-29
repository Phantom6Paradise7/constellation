import type { Link, Tappable } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { nearestFrontier, nothingUntried } from "../src/frontier.js";

const tappable = (key: string, state: Tappable["state"] = "untried"): Tappable => ({ key, name: key, state });
const link = (from: string, to: string, trigger: string): Link => ({
  from,
  to,
  trigger,
  kind: "other",
  confirmed: true,
});

describe("nearestFrontier", () => {
  const states = new Map([
    ["home", [tappable("a", "tried")]],
    ["settings", [tappable("b", "tried")]],
    ["about", [tappable("c"), tappable("d")]],
    ["help", [tappable("e")]],
  ]);

  it("gives the shortest way over known links to a screen with something untried", () => {
    const links = [
      link("home", "settings", "Tap Settings"),
      link("settings", "about", "Tap About"),
      link("home", "help", "Tap Help"),
    ];
    expect(nearestFrontier("home", states, links)).toEqual({
      screen: "help",
      untried: 1,
      steps: ["Tap Help"],
    });
    expect(nearestFrontier("settings", states, links)).toEqual({
      screen: "about",
      untried: 2,
      steps: ["Tap About"],
    });
  });

  it("follows several links, and breaks ties by trigger so every run gives the same hint", () => {
    const links = [
      link("home", "settings", "Tap Settings"),
      link("settings", "about", "Tap About"),
      link("settings", "help", "Tap Help"),
    ];
    expect(nearestFrontier("home", states, links)?.steps).toEqual(["Tap Settings", "Tap About"]);
    expect(nearestFrontier("home", states, [...links].reverse())?.steps).toEqual([
      "Tap Settings",
      "Tap About",
    ]);
  });

  it("says nothing when no known link leads to more", () => {
    expect(nearestFrontier("home", states, [link("settings", "about", "Tap About")])).toBeUndefined();
  });
});

describe("nothingUntried", () => {
  it("is true once every element is tried or skipped", () => {
    expect(
      nothingUntried(new Map([["home", [tappable("a", "tried"), tappable("b", "skipped-risky")]]])),
    ).toBe(true);
    expect(nothingUntried(new Map([["home", [tappable("a", "tried"), tappable("b")]]]))).toBe(false);
  });
});
