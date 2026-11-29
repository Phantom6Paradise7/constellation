import { serializeMap } from "@codual/constellation-core";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapModel } from "../src/map-model.js";
import { keepShowing, type MapFile, useMapFile } from "../src/use-map-file.js";
import { sampleMap } from "./helpers/maps.js";

const ready: MapFile = { kind: "ready", model: mapModel(sampleMap()), isStale: false };
const failed: MapFile = { kind: "failed", message: "It isn't valid JSON." };

describe("keepShowing", () => {
  it("keeps a map showing, marked stale, when a later load fails", () => {
    expect(keepShowing(ready, failed)).toEqual({ ...ready, isStale: true });
  });

  it("shows a failure when no map is showing, and every other result as it comes", () => {
    expect(keepShowing({ kind: "loading" }, failed)).toBe(failed);
    expect(keepShowing(ready, { kind: "missing" })).toEqual({ kind: "missing" });
  });
});

/** A page whose server answers with each of `replies` in turn, then keeps giving the last; it never sends changes. */
function serving(replies: readonly Response[]) {
  const fetches = vi.fn(async () =>
    (replies[Math.min(fetches.mock.calls.length - 1, replies.length - 1)] ?? new Response()).clone(),
  );
  vi.stubGlobal("fetch", fetches);
  vi.stubGlobal(
    "EventSource",
    class {
      onmessage: (() => void) | undefined;
      onopen: (() => void) | undefined;
      close() {}
    },
  );
  return fetches;
}

const mapReply = () => new Response(serializeMap(sampleMap()));
const brokenReply = () => new Response("The map file can't be read.", { status: 422 });

describe("useMapFile", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("tries a failed load again a few times, then shows the failure", async () => {
    vi.useFakeTimers();
    const fetches = serving([brokenReply()]);
    const { result } = renderHook(() => useMapFile());
    await act(() => vi.runAllTimersAsync());
    expect(fetches).toHaveBeenCalledTimes(4);
    expect(result.current.kind).toBe("failed");
  });

  it("shows the map once a load tried again works", async () => {
    vi.useFakeTimers();
    serving([brokenReply(), mapReply()]);
    const { result } = renderHook(() => useMapFile());
    await act(() => vi.runAllTimersAsync());
    expect(result.current).toMatchObject({ kind: "ready", isStale: false });
  });
});
