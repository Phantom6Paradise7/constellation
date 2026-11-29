import type { ScreenElement } from "@codual/constellation-runner";
import { describe, expect, it } from "vitest";
import { appContent, sheetGrabber } from "../src/elements.js";
import { screenFingerprint } from "../src/fingerprint.js";

const element = (
  role: string,
  label: string | undefined,
  frame: ScreenElement["frame"] = [0, 0, 10, 10],
  children: ScreenElement[] = [],
  id?: string,
): ScreenElement => ({
  role,
  ...(label === undefined ? {} : { label }),
  ...(id === undefined ? {} : { id }),
  frame,
  children,
});
const app = (...children: ScreenElement[]) => [element("application", "Notes", [0, 0, 393, 852], children)];

describe("appContent", () => {
  const field = element("textField", undefined, [22, 170, 349, 80], [], "code-field");

  it("leaves out the keyboard and the typing bar and buttons the system shows with it", () => {
    const typing = app(
      field,
      element(
        "other",
        undefined,
        [0, 516, 393, 45],
        [element("other", "Typing Predictions", [0, 516, 393, 45])],
      ),
      element("keyboard", undefined, [0, 561, 393, 233], [element("button", "go", [295, 730, 98, 46])]),
      element("button", "Dictate", [316, 783, 68, 69], [], "dictation"),
    );
    expect(appContent(typing)).toEqual(app(field));
    expect(screenFingerprint(appContent(typing))).toBe(screenFingerprint(app(field)));
  });

  it("keeps the bottom of the screen when no keyboard is up, and leaves out the area around a sheet", () => {
    const tabBar = element("tabBar", undefined, [0, 780, 393, 72]);
    const around = element("other", "dismiss popup", [-393, -852, 1179, 2556], [], "PopoverDismissRegion");
    expect(appContent(app(around, field, tabBar))).toEqual(app(field, tabBar));
  });
});

describe("sheetGrabber", () => {
  it("finds the handle of an open sheet", () => {
    const grabber = element("button", "Sheet Grabber", [159, 394, 76, 25]);
    expect(sheetGrabber(app(grabber))).toBe(grabber);
    expect(sheetGrabber(app(element("button", "Sheet music")))).toBeUndefined();
  });
});
