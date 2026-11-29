import { describe, expect, it } from "vitest";
import { budgetStop } from "../src/exploration.js";

const BUDGET = { maxActions: 10, maxActionsWithoutNewScreen: 3 };

describe("budgetStop", () => {
  it("lets exploring go on within the budget", () => {
    expect(budgetStop({ actions: 9, actionsWithoutNewScreen: 2 }, BUDGET)).toBeUndefined();
  });

  it("stops at the action limit", () => {
    expect(budgetStop({ actions: 10, actionsWithoutNewScreen: 0 }, BUDGET)).toEqual({
      kind: "actions-spent",
    });
  });

  it("stops early after enough actions in a row find no new screen", () => {
    expect(budgetStop({ actions: 4, actionsWithoutNewScreen: 3 }, BUDGET)).toEqual({ kind: "nothing-new" });
  });
});
