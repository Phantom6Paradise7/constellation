import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useScreenAnchor } from "../src/use-screen-anchor.js";

afterEach(() => history.replaceState(null, "", "/"));

describe("useScreenAnchor", () => {
  it("reads the screen from the address and opens another as a step Back returns from", () => {
    history.replaceState(null, "", "/#screen-home");
    const { result } = renderHook(() => useScreenAnchor());
    expect(result.current[0]).toBe("home");
    const before = history.length;
    act(() => result.current[1]("settings"));
    expect(location.hash).toBe("#screen-settings");
    expect(history.length).toBe(before + 1);
  });

  it("adds no step when the same screen, or none again, is chosen", () => {
    const { result } = renderHook(() => useScreenAnchor());
    const before = history.length;
    act(() => result.current[1](undefined));
    act(() => result.current[1]("home"));
    act(() => result.current[1]("home"));
    expect(history.length).toBe(before + 1);
  });
});
