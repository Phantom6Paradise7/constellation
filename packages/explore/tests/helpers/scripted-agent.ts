import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { type AgentAdapter, claude } from "../../src/agents.js";

const SCRIPT = fileURLToPath(new URL("scripted-agent.mjs", import.meta.url));

/** One tool call the scripted agent makes. */
export interface ScriptedCall {
  tool: string;
  args?: Record<string, unknown>;
}

/** An agent that makes `calls` in order and reports a cost the way Claude Code does. */
export function scriptedAgent(calls: readonly ScriptedCall[], transcript: string): AgentAdapter {
  return {
    name: "scripted",
    program: process.execPath,
    passEnv: [],
    command: (instruction, server) => ({
      file: process.execPath,
      args: [SCRIPT],
      env: {
        MCP_URL: server.url,
        MCP_TOKEN: server.token,
        CALLS: JSON.stringify(calls),
        TRANSCRIPT: transcript,
        INSTRUCTION: instruction,
      },
      files: [],
    }),
    meter: claude.meter,
  };
}

const entrySchema = z.object({
  instruction: z.string().optional(),
  tools: z.array(z.string()).optional(),
  tool: z.string().optional(),
  isError: z.boolean().optional(),
  text: z.string().optional(),
});

/** What the scripted agent was told, the tools it was offered and each call's answer. */
export async function readTranscript(file: string) {
  const entries = (await readFile(file, "utf8"))
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => entrySchema.parse(JSON.parse(line)));
  return {
    instruction: entries.find((entry) => entry.instruction !== undefined)?.instruction ?? "",
    tools: entries.find((entry) => entry.tools !== undefined)?.tools ?? [],
    answers: entries.filter((entry) => entry.tool !== undefined),
  };
}

export const transcriptIn = (folder: string) => path.join(folder, "transcript.jsonl");
