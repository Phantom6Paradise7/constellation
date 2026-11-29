import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** Runs a command line tool and returns what it printed; a failure names the tool and keeps its last words. */
export async function runTool(tool: string, args: readonly string[], timeoutMs: number): Promise<string> {
  try {
    const { stdout } = await execFileAsync(tool, args, {
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: timeoutMs,
      killSignal: "SIGKILL",
    });
    return stdout;
  } catch (error) {
    throw new Error(`${tool} ${args.slice(0, 2).join(" ")} failed:\n${lastLines(error)}`, { cause: error });
  }
}

const ERROR_LINE = /\berror:/;
const SUMMARY_LINES = 5;

/** The tool's own error lines, or its last words when it printed none. */
function lastLines(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const lines = [outputOf(error, "stdout"), outputOf(error, "stderr")]
    .join("\n")
    .split("\n")
    .filter((line) => line.trim() !== "");
  const errors = lines.filter((line) => ERROR_LINE.test(line));
  const chosen = errors.length > 0 ? errors : lines;
  return chosen.length > 0 ? chosen.slice(-SUMMARY_LINES).join("\n") : error.message;
}

function outputOf(error: Error, stream: "stdout" | "stderr"): string {
  const output: unknown = stream in error ? Reflect.get(error, stream) : undefined;
  return typeof output === "string" ? output : "";
}
