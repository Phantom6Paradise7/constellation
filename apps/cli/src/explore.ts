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
import { cacheFolder, runnerFor } from "./runner.js";
import { ALLOW_TOKEN_COMMAND, approveTokenCommand } from "./token-command-approval.js";
import { askInTerminal } from "./user.js";
import { askForViewControllers } from "./view-controllers.js";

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
      [ALLOW_TOKEN_COMMAND]: { type: "boolean", default: false },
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
  const stop = new AbortController();
  const interrupt = () => stop.abort(new Error("Stopped."));
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  const terminal = process.stdin.isTTY
    ? { input: process.stdin, output: process.stdout, onInterrupt: interrupt }
    : undefined;
  try {
    const { launch, secretVariables } = await readLogin(folder, process.env, (command) =>
      approveTokenCommand(command, {
        projectFolder: folder,
        cacheFolder: cacheFolder(),
        isAllowedForThisRun: values[ALLOW_TOKEN_COMMAND],
        terminal,
        signal: stop.signal,
      }),
    );
    const runner = runnerFor(secretVariables);
    process.stdout.write(`Building the app and opening it on ${runner.simulatorName}…\n`);
    const running = await runner.openApp(folder, { signal: stop.signal, launch });
    const viewControllers = await askForViewControllers(running, stop.signal);
    if (viewControllers.kind === "unavailable") {
      process.stdout.write(
        `Couldn't ask the app which view controller shows each screen, so the map won't name them: ${viewControllers.reason}\n`,
      );
    }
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
        user: terminal === undefined ? undefined : askInTerminal(terminal),
        askController: viewControllers.kind === "asking" ? viewControllers.ask : undefined,
      });
      process.stdout.write(`\n${formatSummary(result)}\n`);
      await checkCode(folder, mapFolder);
      if (result.agentError !== undefined) throw new Error(result.agentError);
    } finally {
      if (viewControllers.kind === "asking") await viewControllers.stop();
      await running.close();
    }
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

/** Checks the new map against the code; a check that can't run (no screens found in the code) doesn't fail the exploring. */
async function checkCode(folder: string, mapFolder: string) {
  try {
    process.stdout.write(`\n${formatCheck(await checkProject(folder, mapFolder))}\n`);
  } catch (error) {
    process.stdout.write(
      `\nCouldn't check the map against the code: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}
