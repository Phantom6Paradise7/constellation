import type { ConstellationMap, Link, Screen } from "../../src/index.js";

export const image = (digit: string) => `images/${digit.repeat(64)}.webp`;

export const screen = (id: string, overrides: Partial<Screen> = {}): Screen => ({
  id,
  name: id,
  states: [{ kind: "default", key: "", image: image("a"), seenAt: "2026-11-28T10:00:00.000Z" }],
  tappables: [],
  ...overrides,
});

export const link = (from: string, to: string, overrides: Partial<Link> = {}): Link => ({
  from,
  to,
  trigger: `Tap ${to}`,
  kind: "push",
  confirmed: true,
  ...overrides,
});

export const map = (screens: Screen[], links: Link[] = []): ConstellationMap => ({
  version: 2,
  app: { name: "Notes", platform: "ios" },
  screens,
  links,
});

/** A map already in the order `serializeMap` writes. */
export const homeAndSettings = (): ConstellationMap =>
  map(
    [
      screen("home", {
        source: { file: "src/Home.tsx", line: 12 },
        states: [
          { kind: "default", key: "", image: image("a"), seenAt: "2026-11-28T10:00:00.000Z" },
          { kind: "loading", key: "spinner", image: image("b"), seenAt: "2026-11-28T10:00:01.000Z" },
        ],
      }),
      screen("settings"),
    ],
    [link("home", "settings"), link("settings", "home", { kind: "back", trigger: "Tap Back" })],
  );
