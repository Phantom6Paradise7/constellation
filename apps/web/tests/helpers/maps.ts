import type { ConstellationMap } from "@codual/constellation-core";
import { image, link, map, screen } from "../../../../packages/core/tests/helpers/maps.js";

const at = (second: number) => `2026-11-28T10:00:${String(second).padStart(2, "0")}.000Z`;

/**
 * Home opens first and leads to List and Settings; List leads to Detail, which goes back to Home. Settings has an
 * empty state and a menu overlay, an element not tried yet and one skipped as risky. Help is reached by nothing.
 */
export const sampleMap = (): ConstellationMap =>
  map(
    [
      screen("detail", {
        name: "Detail",
        states: [{ kind: "default", key: "", image: image("d"), seenAt: at(3) }],
      }),
      screen("help", {
        name: "Help",
        states: [{ kind: "default", key: "", image: image("e"), seenAt: at(5) }],
      }),
      screen("home", {
        name: "Home",
        states: [{ kind: "default", key: "", image: image("a"), seenAt: at(1) }],
      }),
      screen("list", {
        name: "List",
        states: [{ kind: "default", key: "", image: image("b"), seenAt: at(2) }],
      }),
      screen("settings", {
        name: "Settings",
        states: [
          { kind: "empty", key: "no items", image: image("f"), seenAt: at(7) },
          { kind: "default", key: "", image: image("c"), seenAt: at(4) },
          {
            kind: "overlay",
            key: "menu: Copy, Delete",
            image: image("9"),
            seenAt: at(6),
            tappables: [{ key: "button Delete", name: "Delete", state: "skipped-risky", action: "tap" }],
          },
        ],
        tappables: [
          { key: "button Sign out", name: "Sign out", state: "untried", action: "tap" },
          { key: "button Done", name: "Done", state: "tried", action: "tap" },
        ],
      }),
    ],
    [
      link("detail", "home", { trigger: "Tap Back", kind: "back" }),
      link("home", "list", { trigger: "Tap Show the full list of saved items" }),
      link("home", "settings", { trigger: "Tap Settings" }),
      link("home", "settings", { trigger: "Swipe left" }),
      link("list", "detail", { trigger: "Tap First item" }),
    ],
  );

/** The sample map with a launch screen, seen first, that the app leaves for Home by itself. */
export function withLaunchScreen(given: ConstellationMap = sampleMap()): ConstellationMap {
  const splash = screen("launch", {
    name: "Splash",
    states: [{ kind: "default", key: "", image: image("8"), seenAt: at(0) }],
  });
  return {
    ...given,
    screens: [...given.screens, splash],
    links: [...given.links, link("launch", "home", { trigger: "App opens", kind: "auto" })],
  };
}

/**
 * The sample map checked against the code: Home and Settings drawn by their own views, List and Detail by one
 * (`ItemsScreen`), only Home's Settings link found in the code, and an About screen not reached yet.
 */
export function checkedMap(given: ConstellationMap = sampleMap()): ConstellationMap {
  const views: Readonly<Record<string, [string, number]>> = {
    home: ["HomeScreen", 12],
    settings: ["SettingsView", 8],
    list: ["ItemsScreen", 20],
    detail: ["ItemsScreen", 20],
  };
  return {
    ...given,
    version: 4,
    screens: given.screens.map((each) => {
      const view = views[each.id];
      return view === undefined
        ? each
        : { ...each, view: view[0], source: { file: `App/${view[0]}.swift`, line: view[1] } };
    }),
    links: given.links.map((each) =>
      each.trigger === "Tap Settings"
        ? { ...each, source: { file: "App/HomeScreen.swift", line: 30 } }
        : each,
    ),
    code: {
      views: 5,
      unreached: [
        {
          view: "AboutScreen",
          source: { file: "App/AboutScreen.swift", line: 4 },
          openedFrom: [
            { view: "SettingsView", opening: "push", source: { file: "App/SettingsView.swift", line: 40 } },
          ],
        },
      ],
    },
  };
}
