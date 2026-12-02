import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { terminalPerson } from "../src/person.js";

/** A terminal that types each of `lines` once the line before it has been asked for. */
function terminal(lines: readonly string[]) {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = "";
  const left = [...lines];
  output.on("data", (chunk: Buffer) => {
    shown += chunk.toString();
    if (/(: |> )$/.test(shown)) input.write(`${left.shift() ?? ""}\n`);
  });
  const onInterrupt = vi.fn();
  return { person: terminalPerson({ input, output, onInterrupt }), shown: () => shown };
}

const NEVER = new AbortController().signal;

describe("terminalPerson", () => {
  it.each([
    ["", "signed-in"],
    ["s", "skip"],
    ["Q", "stop"],
  ] as const)("reads %j as %s", async (line, answer) => {
    expect(await terminal([line]).person.signIn(NEVER)).toBe(answer);
  });

  it("tells the person to sign in on the simulator themselves, and asks again on anything else", async () => {
    const { person, shown } = terminal(["yes", "s"]);
    expect(await person.signIn(NEVER)).toBe("skip");
    expect(shown()).toMatch(/never types one\.\nSign in on the simulator yourself/);
    expect(shown()).toMatch(/Press Enter once you're signed in, S to skip this screen, or Q to stop: $/);
  });

  it("stops waiting once exploring stops", async () => {
    const stopping = new AbortController();
    const waiting = terminalPerson({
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
    const closing = terminalPerson({ input, output: new PassThrough(), onInterrupt: vi.fn() });
    const answer = closing.signIn(NEVER);
    input.end();
    expect(await answer).toBe("stop");
    await expect(closing.ask("Which plan?", NEVER)).rejects.toThrow(/input is closed/);
    expect(await closing.signIn(NEVER)).toBe("stop");
  });

  it("shows the agent's question and returns the person's answer", async () => {
    const { person, shown } = terminal(["  Use the guest plan. "]);
    expect(await person.ask("Which plan should I pick?", NEVER)).toBe("Use the guest plan.");
    expect(shown()).toMatch(/The agent asks: Which plan should I pick\?\n> $/);
  });
});
