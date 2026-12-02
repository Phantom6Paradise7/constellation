import path from "node:path";
import { parseArgs } from "node:util";
import { checkProject, formatCheck } from "@codual/constellation-code";
import { MAP_FOLDER } from "@codual/constellation-core";
import {
  AGENT_NAMES,
  AGENTS,
  explore as exploreApp,
  FOCUSES,
  formatSummary,
  isOnPath,
  readLogin,
} from "@codual/constellation-explore";
import { z } from "zod";
import { projectFolder } from "./folder.js";
import { terminalPerson } from "./person.js";
import { runnerFor } from "./runner.js";

const MAX_MINUTES = 240;
const MINUTES_ERROR = `--minutes must be a number above 0, up to ${MAX_MINUTES}.`;
const CHOICES = new Intl.ListFormat("en-GB", { type: "disjunction" });
const choiceError = (option: string, choices: readonly string[]) =>
  `--${option} must be ${CHOICES.format(choices)}.`;

const optionsSchema = z.object({
  minutes: z.coerce.number(MINUTES_ERROR).positive(MINUTES_ERROR).max(MAX_MINUTES, MINUTES_ERROR),
  focus: z.enum(FOCUSES, choiceError("focus", FOCUSES)),
  agent: z.enum(AGENT_NAMES, choiceError("agent", AGENT_NAMES)),
});

/**
 * `constellation explore`: opens the app, lets the user's coding agent explore it with Constellation's tools, and
 * writes the map and its screenshots.
 */
export async function explore(args: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      minutes: { type: "string", default: "10" },
      focus: { type: "string", default: "everything" },
      agent: { type: "string", default: "claude" },
      out: { type: "string" },
    },
  });
  const folder = await projectFolder(positionals[0]);
  const options = optionsSchema.safeParse(values);
  if (!options.success) throw new Error(options.error.issues.map((issue) => issue.message).join("\n"));
  const { minutes, focus, agent } = options.data;
  if (!(await isOnPath(AGENTS[agent].program))) {
    throw new Error(
      `${agent} isn't installed, or isn't on your PATH. Install it, or choose another agent with --agent.`,
    );
  }
  const mapFolder = path.resolve(values.out ?? path.join(folder, MAP_FOLDER));
  const { launch, secretVariables } = await readLogin(folder, process.env);
  const runner = runnerFor(secretVariables);
  const stop = new AbortController();
  const interrupt = () => stop.abort(new Error("Stopped."));
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    process.stdout.write(`Building the app and opening it on ${runner.simulatorName}…\n`);
    const running = await runner.openApp(folder, { signal: stop.signal, launch });
    try {
      process.stdout.write(`Exploring with ${agent} for up to ${minutes} min…\n`);
      const result = await exploreApp({
        app: running,
        appName: running.app.scheme,
        mapFolder,
        agent: AGENTS[agent],
        focus,
        minutes,
        signal: stop.signal,
        person: process.stdin.isTTY
          ? terminalPerson({ input: process.stdin, output: process.stdout, onInterrupt: interrupt })
          : undefined,
      });
      process.stdout.write(`\n${formatSummary(result)}\n`);
      await checkCode(folder, mapFolder);
      if (result.stop.kind === "sign-in") {
        process.stdout.write(
          `There was no terminal to ask you to sign in. Sign in once in the app on ${runner.simulatorName} (open it in Simulator), or set a token in constellation.json, then explore again.\n`,
        );
      }
      if (result.agentError !== undefined) throw new Error(result.agentError);
    } finally {
      await running.close();
    }
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

/** Checks the new map against the code; a check that can't run (no SwiftUI code) doesn't fail the exploring. */
async function checkCode(folder: string, mapFolder: string) {
  try {
    process.stdout.write(`\n${formatCheck(await checkProject(folder, mapFolder))}\n`);
  } catch (error) {
    process.stdout.write(
      `\nCouldn't check the map against the code: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}
