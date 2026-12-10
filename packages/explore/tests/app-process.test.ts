import { describe, expect, it } from "vitest";
import { readAppProcess } from "../src/app-process.js";

const JOBS = [
  "PID\tStatus\tLabel",
  "-\t0\tcom.apple.mobilenotes.datastore",
  "40548\t0\tUIKitApplication:com.acme.notes[a308][rb-legacy]",
  "40611\t0\tUIKitApplication:com.acme.notes.widgets[b1c2][rb-legacy]",
  "-\t0\tUIKitApplication:com.acme.habits[9f00][rb-legacy]",
  "0\t0\tUIKitApplication:com.acme.mail[1d2e][rb-legacy]",
].join("\n");

describe("readAppProcess", () => {
  it("finds the running app's process by its exact id", () => {
    expect(readAppProcess(JOBS, "com.acme.notes")).toBe(40548);
    expect(readAppProcess(JOBS, "com.acme.notes.widgets")).toBe(40611);
  });

  it("is undefined when the app isn't running or isn't there", () => {
    expect(readAppProcess(JOBS, "com.acme.habits")).toBeUndefined();
    expect(readAppProcess(JOBS, "com.acme.mail")).toBeUndefined();
  });
});
