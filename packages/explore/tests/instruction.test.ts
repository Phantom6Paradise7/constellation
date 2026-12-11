import { describe, expect, it } from "vitest";
import { explorationInstruction } from "../src/instruction.js";

const BASE = {
  focus: "everything",
  minutes: 10,
  budget: { maxActions: 200, maxActionsWithoutNewScreen: 25 },
} as const;

describe("explorationInstruction", () => {
  it("names the screens earlier runs missed, for the agent to look for", () => {
    expect(explorationInstruction({ ...BASE, missing: ["History", "Donate"] })).toContain(
      "- The app's code has screens no run has reached yet: History, Donate. Look for ways to them, such as tabs, menus and settings.",
    );
  });

  it("says nothing of missed screens when there are none, and lists at most 30", () => {
    expect(explorationInstruction(BASE)).not.toContain("no run has reached");
    const many = Array.from({ length: 32 }, (_, index) => `Screen ${index + 1}`);
    expect(explorationInstruction({ ...BASE, missing: many })).toContain("Screen 30, and 2 more.");
  });
});
