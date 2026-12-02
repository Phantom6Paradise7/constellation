import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "../src/person.js";
import { pausingWhileAsked, timeLimit } from "../src/time-limit.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("timeLimit", () => {
  it("doesn't count the time it is paused", () => {
    const onEnd = vi.fn();
    const limit = timeLimit(1000, onEnd);
    limit.start();
    vi.advanceTimersByTime(600);
    limit.pause();
    vi.advanceTimersByTime(60_000);
    limit.resume();
    vi.advanceTimersByTime(399);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("starts paused when the person is being asked as it starts, and never runs once cleared", () => {
    const onEnd = vi.fn();
    const limit = timeLimit(1000, onEnd);
    limit.pause();
    limit.start();
    vi.advanceTimersByTime(5000);
    expect(onEnd).not.toHaveBeenCalled();
    limit.clear();
    limit.resume();
    vi.advanceTimersByTime(5000);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("is paused while the person signs in or answers, so a slow answer can't end exploring", async () => {
    const onEnd = vi.fn();
    const limit = timeLimit(1000, onEnd);
    const slow = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const person: Person = {
      signIn: async () => {
        await slow(10_000);
        return "signed-in";
      },
      ask: async () => {
        await slow(10_000);
        return "Yes.";
      },
    };
    const asked = pausingWhileAsked(person, limit);
    const signal = new AbortController().signal;
    limit.start();
    const signedIn = asked.signIn(signal);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await signedIn).toBe("signed-in");
    const answered = asked.ask("Pick the guest plan?", signal);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await answered).toBe("Yes.");
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onEnd).toHaveBeenCalledOnce();
  });
});
