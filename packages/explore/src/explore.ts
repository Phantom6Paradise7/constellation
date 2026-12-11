import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  type ConstellationMap,
  type ControllerName,
  MAP_FILE,
  parseMap,
  serializeMap,
  viewTitles,
} from "@codual/constellation-core";
import { type AgentExit, startAgent } from "./agent-process.js";
import type { AgentAdapter, Spend } from "./agents.js";
import { Exploration, type ExploredApp } from "./exploration.js";
import { explorationInstruction, type Focus } from "./instruction.js";
import { recordLaunchScreen } from "./launch.js";
import { serveTools } from "./server.js";
import type { SettleTiming } from "./settled-screen.js";
import type { Budget, StopReason } from "./stops.js";
import { pausingWhileAsked, type TimeLimit, timeLimit } from "./time-limit.js";
import type { User } from "./user.js";

export const DEFAULT_BUDGET: Budget = { maxActions: 200, maxActionsWithoutNewScreen: 25 };
/**
 * How long an agent told to stop gets to finish its turn before it is stopped; long enough for a turn with a large
 * context, since only an agent that ends by itself reports what it cost.
 */
const WIND_DOWN_MS = 60_000;
const ERROR_LINES = 5;

export interface ExploreOptions {
  app: ExploredApp;
  appName: string;
  /** Where the map file and its images are written; a map already there is carried on from. */
  mapFolder: string;
  agent: AgentAdapter;
  focus: Focus;
  minutes: number;
  budget?: Budget;
  /** Stops exploring early; the map found so far is still written. */
  signal?: AbortSignal;
  now?: () => Date;
  settle?: SettleTiming;
  /** Who signs in at a password field and answers the agent; without one, that screen is skipped. */
  user?: User | undefined;
  /** Asks the running app which view controller shows the screen; undefined when it can't say. */
  askController?: (() => Promise<ControllerName | undefined>) | undefined;
}

export interface ExploreResult {
  stop: StopReason;
  map: ConstellationMap;
  actions: number;
  /** Whether a sign-in screen was skipped because there was no user to ask. */
  skippedSignInUnasked: boolean;
  seconds: number;
  /** Undefined when the agent didn't run or didn't say. */
  spend: Spend | undefined;
  mapFile: string;
  /** The agent's last error lines, when it failed. */
  agentError: string | undefined;
}

/**
 * Looks at the first screen, then lets the agent explore until it calls done, a limit is reached or it exits, and
 * writes the map. It doesn't start the agent when exploring stops at the first screen, such as at sign-in.
 */
export async function explore(options: ExploreOptions): Promise<ExploreResult> {
  const startedAt = Date.now();
  const budget = options.budget ?? DEFAULT_BUDGET;
  await mkdir(options.mapFolder, { recursive: true });
  const mapFile = path.join(options.mapFolder, MAP_FILE);
  const previous = await readMap(mapFile);
  const limit = timeLimit(options.minutes * 60_000, () => exploration.finish({ kind: "time-up" }));
  const user = options.user === undefined ? undefined : pausingWhileAsked(options.user, limit);
  const exploration = new Exploration({ ...options, budget, previous, user });
  const interrupt = () => exploration.finish({ kind: "interrupted" });
  if (options.signal?.aborted === true) interrupt();
  options.signal?.addEventListener("abort", interrupt);
  try {
    const first = await exploration.firstLook(() =>
      recordLaunchScreen(exploration, options.app, options.mapFolder),
    );
    const run =
      first.stop === undefined
        ? await runAgent(exploration, limit, { ...options, budget, missing: missingScreens(previous) })
        : undefined;
    return await finishRun(exploration, options, { startedAt, mapFile, run });
  } finally {
    options.signal?.removeEventListener("abort", interrupt);
  }
}

interface Run {
  exit: AgentExit;
  spend: Spend | undefined;
}

async function finishRun(
  exploration: Exploration,
  options: ExploreOptions,
  { startedAt, mapFile, run }: { startedAt: number; mapFile: string; run: Run | undefined },
): Promise<ExploreResult> {
  const stop = await exploration.stopped;
  const map = exploration.map();
  // Written beside it, then renamed over it, so a page reading the map never sees half a file.
  const written = `${mapFile}.${process.pid}.tmp`;
  await writeFile(written, serializeMap(map));
  await rename(written, mapFile);
  return {
    stop,
    map,
    actions: exploration.actions,
    skippedSignInUnasked: exploration.skippedSignInUnasked,
    seconds: Math.round((Date.now() - startedAt) / 1000),
    spend: run?.spend,
    mapFile,
    // An agent stopped for another reason may exit with an error from being stopped; that's not news.
    agentError:
      run !== undefined && stop.kind === "agent-exited"
        ? agentError(options.agent.name, run.exit)
        : undefined,
  };
}

/** Runs the agent until exploring stops, then stops it; it never outlives this call. */
async function runAgent(
  exploration: Exploration,
  limit: TimeLimit,
  options: ExploreOptions & { budget: Budget; missing: string[] },
): Promise<Run> {
  const { agent, focus, minutes, budget, missing } = options;
  const served = await serveTools(exploration);
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-agent-"));
  limit.start();
  try {
    const command = agent.command(explorationInstruction({ focus, minutes, budget, missing }), served.server);
    for (const file of command.files) {
      await writeFile(path.join(folder, file.path), file.text, { mode: 0o600 });
    }
    const meter = agent.meter();
    const running = startAgent(command, { folder, passEnv: agent.passEnv, onLine: meter.read });
    const exited = running.exited.finally(() => exploration.finish({ kind: "agent-exited" }));
    try {
      await exploration.stopped;
      await Promise.race([exited, delay(WIND_DOWN_MS)]);
    } finally {
      running.stop();
    }
    return { exit: await exited, spend: meter.spend() };
  } finally {
    limit.clear();
    await served.close();
    await rm(folder, { recursive: true, force: true });
  }
}

/** The screens the last code check found in the code but not on the map, by name; none on the first run. */
const missingScreens = (map: ConstellationMap | undefined): string[] =>
  viewTitles(map?.code?.unreached.map((view) => view.view) ?? []);

/** The map an earlier run left, or undefined on the first run. */
async function readMap(file: string): Promise<ConstellationMap | undefined> {
  try {
    return parseMap(await readFile(file, "utf8"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function agentError(name: string, exit: AgentExit): string | undefined {
  if (exit.outcome === "failed-to-start") return `${name} couldn't start (${exit.reason}). Is it installed?`;
  if (exit.code === 0 || exit.code === null) return undefined;
  const lines = exit.stderr.trim().split("\n").slice(-ERROR_LINES).join("\n");
  return `${name} stopped with an error${lines === "" ? "." : `:\n${lines}`}`;
}
