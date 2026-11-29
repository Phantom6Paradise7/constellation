import type { Tappable } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import {
  controlAround,
  isRisky,
  markTried,
  tappableAt,
  tappablesOn,
  withNewTappables,
} from "../src/tappables.js";
import { element } from "./helpers/elements.js";

const tappable = (key: string, state: Tappable["state"] = "untried"): Tappable => ({ key, name: key, state });

describe("the untried list", () => {
  it("lists each tappable element once, by role and label", () => {
    const screen = [
      element("application", "Notes", {
        children: [
          element("text", "Hello"),
          element("button", "Add"),
          element("button", "Add"),
          element("cell", "Milk"),
        ],
      }),
    ];
    expect(tappablesOn(screen).map((each) => `${each.role}:${each.label}`)).toEqual([
      "button:Add",
      "cell:Milk",
    ]);
  });

  it("adds new elements as untried, skips risky ones, and keeps what is known", () => {
    const known = [tappable("button:Add", "tried")];
    const screen = [element("button", "Add"), element("button", "Rename"), element("button", "Delete note")];
    expect(withNewTappables(known, screen)).toEqual([
      tappable("button:Add", "tried"),
      { key: "button:Rename", name: "Rename", state: "untried" },
      { key: "button:Delete note", name: "Delete note", state: "skipped-risky" },
    ]);
  });

  it("ignores numbers in a label's key, so a count changing keeps its state", () => {
    const [first] = withNewTappables([], [element("button", "3 players")]);
    expect(withNewTappables(markTried([first!], first!.key), [element("button", "4 players")])).toEqual([
      { key: "button:# players", name: "3 players", state: "tried" },
    ]);
  });

  it("keeps an element's id whole, so numbered ids stay apart", () => {
    const options = [
      element("button", "Option", { id: "option-1" }),
      element("button", "Option", { id: "option-2" }),
    ];
    expect(withNewTappables([], options).map((each) => each.key)).toEqual([
      "button:option-1",
      "button:option-2",
    ]);
  });

  it("marks only the tapped element tried", () => {
    expect(markTried([tappable("a"), tappable("b")], "b")).toEqual([tappable("a"), tappable("b", "tried")]);
  });

  it("finds the innermost tappable under a point, not the text inside it", () => {
    const button = element("button", "Settings", { children: [element("text", "Settings")] });
    expect(tappableAt([element("application", "Notes", { children: [button] })], { x: 5, y: 5 })).toBe(
      button,
    );
    expect(tappableAt([button], { x: 50, y: 50 })).toBeUndefined();
  });

  it("finds a repeated control under a point, not only the first of its kind", () => {
    const second = element("button", "Delete", { frame: [0, 50, 10, 10] });
    expect(tappableAt([element("button", "Delete"), second], { x: 5, y: 55 })).toBe(second);
  });

  it("presses the control around a text, or the element itself when nothing around it is tappable", () => {
    const text = element("text", "Sure?", { id: "confirmationText" });
    const button = element("button", undefined, { id: "deleteAccountButton", children: [text] });
    expect(controlAround([element("application", "Notes", { children: [button] })], text)).toBe(button);
    expect(controlAround([text], text)).toBe(text);
  });
});

describe("isRisky", () => {
  it("treats whole risky words as risky, not words that contain them", () => {
    const risky = [
      "Delete",
      "Pay now",
      "Sign out",
      "Log out",
      "Send",
      "Report user",
      "Unsubscribe",
      "Buy",
      "Share",
    ];
    for (const name of [
      ...risky,
      "Post",
      "Submit",
      "Order",
      "Checkout",
      "Reset",
      "Leave group",
      "Transfer",
    ]) {
      expect(isRisky(element("button", name)), name).toBe(true);
    }
    for (const name of ["Display", "Blocks", "Sender", "Settings", "Repost history", "Reorder"]) {
      expect(isRisky(element("button", name)), name).toBe(false);
    }
  });

  it("reads the whole label and the id, not only the name a person sees first", () => {
    const confirm = element("button", "Confirm, Pay $5", {
      children: [element("text", "Confirm"), element("text", "Pay $5")],
    });
    expect(isRisky(confirm)).toBe(true);
    expect(isRisky(element("button", "Go", { id: "deleteAccountButton" }))).toBe(true);
    expect(isRisky(element("button", "Go", { id: "action-sign-out" }))).toBe(true);
    expect(isRisky(element("button", "Go", { id: "signOutline" }))).toBe(false);
  });
});
