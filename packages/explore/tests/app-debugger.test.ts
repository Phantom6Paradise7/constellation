import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachDebugger, type DebuggerStart } from "../src/app-debugger.js";

const FAKE_LLDB = fileURLToPath(new URL("helpers/fake-lldb.mjs", import.meta.url));
const APP = 40548;

function attached(start: DebuggerStart) {
  if (start.kind !== "attached") throw new Error(`Expected to attach: ${start.reason}`);
  return start.appDebugger;
}

describe("attachDebugger", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("asks the app for its view controllers, as often as asked, then detaches", async () => {
    const appDebugger = attached(await attachDebugger(APP, { program: FAKE_LLDB }));
    for (const _ of [1, 2, 3]) {
      expect(await appDebugger.printHierarchy()).toContain(
        "<Notes.NoteViewController: 0x3>, state: appeared",
      );
    }
    await Promise.all([appDebugger.detach(), appDebugger.detach()]);
    expect(await appDebugger.printHierarchy()).toBeUndefined();
  });

  it("says why it couldn't attach", async () => {
    vi.stubEnv("FAKE_LLDB", "no-process");
    expect(await attachDebugger(APP, { program: FAKE_LLDB })).toEqual({
      kind: "failed",
      reason: "error: attach failed: no such process",
    });
  });

  it("gives up on a debugger that doesn't attach in time", async () => {
    vi.stubEnv("FAKE_LLDB", "silent-attach");
    expect(await attachDebugger(APP, { program: FAKE_LLDB, attachTimeoutMs: 300 })).toEqual({
      kind: "failed",
      reason: "The debugger didn't attach in time.",
    });
  });

  it("stops attaching when told to", async () => {
    vi.stubEnv("FAKE_LLDB", "silent-attach");
    const stop = new AbortController();
    const start = attachDebugger(APP, { program: FAKE_LLDB, signal: stop.signal });
    stop.abort();
    expect(await start).toMatchObject({ kind: "failed" });
  });

  it("says when there is no debugger", async () => {
    expect(await attachDebugger(APP, { program: "/no/such/lldb" })).toEqual({
      kind: "failed",
      reason: "Apple's debugger (lldb) wasn't found. It comes with Xcode.",
    });
  });

  it("stops a debugger that can't let the app run again after asking, so the app isn't left paused", async () => {
    vi.stubEnv("FAKE_LLDB", "stuck-paused");
    const appDebugger = attached(await attachDebugger(APP, { program: FAKE_LLDB }));
    expect(await appDebugger.printHierarchy()).toBeUndefined();
    expect(await appDebugger.printHierarchy()).toBeUndefined();
    await appDebugger.detach();
  });

  it("answers questions asked together one at a time, then detaches", async () => {
    const appDebugger = attached(await attachDebugger(APP, { program: FAKE_LLDB }));
    const [first, second] = await Promise.all([appDebugger.printHierarchy(), appDebugger.printHierarchy()]);
    expect([first, second].every((reply) => reply?.includes("Notes.NoteViewController"))).toBe(true);
    await appDebugger.detach();
  });

  it("stops a debugger that doesn't quit in time", async () => {
    vi.stubEnv("FAKE_LLDB", "silent-quit");
    const appDebugger = attached(await attachDebugger(APP, { program: FAKE_LLDB, askTimeoutMs: 300 }));
    await appDebugger.detach();
    expect(await appDebugger.printHierarchy()).toBeUndefined();
  });

  it("stops a debugger that doesn't answer in time, and isn't asked again", async () => {
    vi.stubEnv("FAKE_LLDB", "silent-ask");
    const appDebugger = attached(await attachDebugger(APP, { program: FAKE_LLDB, askTimeoutMs: 300 }));
    expect(await appDebugger.printHierarchy()).toBeUndefined();
    expect(await appDebugger.printHierarchy()).toBeUndefined();
    await appDebugger.detach();
  });
});
