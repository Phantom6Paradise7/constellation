import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { askInTerminal } from "../src/user.js";

/** A terminal that types each of `lines` once the line before it has been asked for. */
function terminal(lines: readonly string[]) {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = "";
  const left = [...lines];
  output.on("data", (chunk: Buffer) => {
    shown += chunk.toString();
    if (/(\. |> )$/.test(shown)) input.write(`${left.shift() ?? ""}\n`);
  });
  const onInterrupt = vi.fn();
  return { user: askInTerminal({ input, output, onInterrupt }), shown: () => shown };
}

const NEVER = new AbortController().signal;

describe("askInTerminal", () => {
  it.each([
    ["", "signed-in"],
    ["S", "skip"],
  ] as const)("reads %j as %s", async (line, answer) => {
    expect(await terminal([line]).user.signIn(NEVER)).toBe(answer);
  });

  it("asks the user to sign in on the simulator, and asks again on anything else", async () => {
    const { user, shown } = terminal(["q", "s"]);
    expect(await user.signIn(NEVER)).toBe("skip");
    const prompt =
      "\nSign in on the simulator. When you're fully signed in, press Enter. Press S to skip this screen. ";
    expect(shown()).toBe(prompt.repeat(2));
  });

  it("stops waiting once exploring stops", async () => {
    const stopping = new AbortController();
    const waiting = askInTerminal({
      input: new PassThrough(),
      output: new PassThrough(),
      onInterrupt: vi.fn(),
    });
    const answer = waiting.signIn(stopping.signal);
    stopping.abort();
    expect(await answer).toBe("stop");
  });

  it("stops when the input closes (Ctrl+D), and answers nothing after", async () => {
    const input = new PassThrough();
    const closing = askInTerminal({ input, output: new PassThrough(), onInterrupt: vi.fn() });
    const answer = closing.signIn(NEVER);
    input.end();
    expect(await answer).toBe("stop");
    await expect(closing.ask("Which plan?", NEVER)).rejects.toThrow(/input is closed/);
    expect(await closing.signIn(NEVER)).toBe("stop");
  });

  it("shows the agent's question and returns the user's answer", async () => {
    const { user, shown } = terminal(["  Use the guest plan. "]);
    expect(await user.ask("Which plan should I pick?", NEVER)).toBe("Use the guest plan.");
    expect(shown()).toMatch(/The agent asks: Which plan should I pick\?\n> $/);
  });
});
