import { describe, expect, it } from "vitest";
import { startAgent } from "../src/agent-process.js";
import type { AgentCommand } from "../src/agents.js";

/** Starts `script` in Node as the agent; returns its exit and the lines it printed. */
async function runScript(script: string, env: Record<string, string> = {}) {
  const lines: string[] = [];
  const command: AgentCommand = { file: process.execPath, args: ["-e", script], env, files: [] };
  const exit = await startAgent(command, { folder: ".", passEnv: [], onLine: (line) => lines.push(line) })
    .exited;
  return { exit, lines };
}

const LEFT_RUNNING =
  "require('node:child_process').spawn('sleep', ['60'], { stdio: 'inherit' }).unref(); console.log('bye')";

describe("startAgent", () => {
  it("finishes when the agent exits, stopping what it left running with the output open", async () => {
    const startedAt = Date.now();
    const { exit, lines } = await runScript(LEFT_RUNNING);
    expect(exit).toMatchObject({ outcome: "exited", code: 0 });
    expect(lines).toEqual(["bye"]);
    expect(Date.now() - startedAt).toBeLessThan(10_000);
  });

  it("passes on only the environment the agent needs", async () => {
    process.env.CONSTELLATION_TEST_SECRET = "hidden";
    const script =
      "console.log(JSON.stringify([process.env.CONSTELLATION_TEST_SECRET ?? null, process.env.GIVEN]))";
    const { lines } = await runScript(script, { GIVEN: "yes" });
    expect(lines).toEqual(['[null,"yes"]']);
    delete process.env.CONSTELLATION_TEST_SECRET;
  });

  it("keeps the end of what the agent says on its error output", async () => {
    const { exit } = await runScript(
      "process.stderr.write('x'.repeat(100000) + 'the end'); process.exitCode = 3",
    );
    expect(exit).toMatchObject({ outcome: "exited", code: 3 });
    expect(exit.outcome === "exited" && exit.stderr.endsWith("the end")).toBe(true);
  });

  it("says when the agent can't start", async () => {
    const command: AgentCommand = { file: "constellation-no-such-agent", args: [], env: {}, files: [] };
    const agent = startAgent(command, { folder: ".", passEnv: [], onLine: () => undefined });
    expect(await agent.exited).toMatchObject({ outcome: "failed-to-start" });
  });
});
