import { spawn } from "node:child_process";
import { access, constants, stat } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import type { AgentCommand } from "./agents.js";

/** Only the last this much of the agent's error output is kept, so a chatty agent can't fill memory. */
const MAX_ERROR_BYTES = 64 * 1024;
const STOP_GRACE_MS = 5_000;
// What any agent needs to find its tools, its login and a temporary folder.
const BASE_ENV = ["PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "TERM"];
const GROUP_GONE: ReadonlySet<string> = new Set(["ESRCH", "EPERM"]);

export type AgentExit =
  | { outcome: "exited"; code: number | null; stderr: string }
  | { outcome: "failed-to-start"; reason: string };

export interface AgentProcess {
  exited: Promise<AgentExit>;
  /** Stops the agent and everything it started, and nothing else. */
  stop(): void;
}

export interface AgentProcessOptions {
  folder: string;
  /** Inherited variables it may see beyond the basics: exact names, or prefixes ending in `_`. */
  passEnv: readonly string[];
  /** Hears each line the agent prints. */
  onLine(line: string): void;
}

/**
 * Starts the agent in `folder` without a shell, with only the environment it needs. It runs in its own process
 * group, so stopping it also stops the tools it started.
 */
export function startAgent(
  command: AgentCommand,
  { folder, passEnv, onLine }: AgentProcessOptions,
): AgentProcess {
  const child = spawn(command.file, [...command.args], {
    cwd: folder,
    env: { ...allowedEnv(passEnv), ...command.env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  createInterface({ input: child.stdout }).on("line", onLine);
  const stderr = keepTail(child.stderr);
  const isRunning = () => child.exitCode === null && child.signalCode === null;
  const signalGroup = (signal: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      // ESRCH: the group is gone. EPERM: macOS reports it for a group left with only exited processes.
      if (!(error instanceof Error && "code" in error && GROUP_GONE.has(String(error.code)))) throw error;
    }
  };
  const exited = new Promise<AgentExit>((resolve) => {
    child.once("error", (error) => resolve({ outcome: "failed-to-start", reason: error.message }));
    // Anything the agent left running is stopped as it exits, or it could hold the output open forever.
    child.once("exit", () => signalGroup("SIGKILL"));
    child.once("close", (code) => resolve({ outcome: "exited", code, stderr: stderr() }));
  });
  return {
    exited,
    stop: () => {
      if (!isRunning()) return;
      signalGroup("SIGTERM");
      setTimeout(() => isRunning() && signalGroup("SIGKILL"), STOP_GRACE_MS).unref();
    },
  };
}

/** Whether `program` can be started by name, so an agent that isn't installed is found before anything is built. */
export async function isOnPath(program: string): Promise<boolean> {
  const folders = (process.env.PATH ?? "").split(path.delimiter).filter((folder) => folder !== "");
  const found = await Promise.all(folders.map((folder) => isProgram(path.join(folder, program))));
  return found.includes(true);
}

/** An executable file: a folder is "executable" too, and isn't a program. */
async function isProgram(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

function allowedEnv(passEnv: readonly string[]): Record<string, string> {
  const prefixes = passEnv.filter((name) => name.endsWith("_"));
  const isAllowed = (name: string) =>
    BASE_ENV.includes(name) || passEnv.includes(name) || prefixes.some((prefix) => name.startsWith(prefix));
  return Object.fromEntries(
    Object.entries(process.env).flatMap(([name, value]) =>
      value !== undefined && isAllowed(name) ? [[name, value]] : [],
    ),
  );
}

/** Keeps the last of what a stream sends; returns a reader for it. */
function keepTail(stream: NodeJS.ReadableStream): () => string {
  let kept = Buffer.alloc(0);
  stream.on("data", (chunk: Buffer) => {
    kept = Buffer.concat([kept, chunk]);
    if (kept.length > MAX_ERROR_BYTES) kept = kept.subarray(kept.length - MAX_ERROR_BYTES);
  });
  return () => kept.toString("utf8");
}
