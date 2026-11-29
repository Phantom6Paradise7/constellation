import { describe, expect, it } from "vitest";
import type { Sighting } from "../src/exploration.js";
import { doneRefusal } from "../src/tools.js";
import { tappable } from "./helpers/tappables.js";

const tried = [tappable("button:Settings", "tried")];
const sighting = (overrides: Partial<Sighting> = {}): Sighting => ({
  screen: { id: "home", name: "Tables", states: [], tappables: tried },
  view: "seen before",
  elements: [],
  tappables: tried,
  elsewhere: { screen: "settings", name: "Settings", untried: 3, steps: ["Tap Settings"] },
  stop: undefined,
  ...overrides,
});
const LEFT = { elements: 3, screens: 1 };

describe("doneRefusal", () => {
  it("refuses while elements are untried and time is left, saying what is left and the way there", () => {
    expect(doneRefusal("Saw enough.", sighting(), LEFT)).toBe(
      [
        "Not done: 3 elements on 1 screens are untried, and there is time left.",
        'Nothing untried here. "Settings" has 3 untried: Tap Settings.',
        `Keep exploring. If you can't go on, call done with a reason starting "blocked:", such as "blocked: needs sign-in" or "blocked: only risky elements are left".`,
      ].join("\n"),
    );
  });

  it.each(["blocked: needs sign-in", "Blocked: only risky elements are left"])(
    'accepts the reason "%s"',
    (reason) => {
      expect(doneRefusal(reason, sighting(), LEFT)).toBeUndefined();
    },
  );

  it("accepts any reason once nothing is untried or exploring has stopped", () => {
    expect(doneRefusal("Saw enough.", sighting(), { elements: 0, screens: 0 })).toBeUndefined();
    expect(doneRefusal("Saw enough.", sighting({ stop: { kind: "time-up" } }), LEFT)).toBeUndefined();
  });

  it("doesn't take a reason that only mentions being blocked, or only risky elements", () => {
    expect(doneRefusal("I am not blocked: just done", sighting(), LEFT)).toBeDefined();
    expect(doneRefusal("only risky elements left", sighting(), LEFT)).toBeDefined();
  });
});
