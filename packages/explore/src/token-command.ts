import { startTool } from "@codual/runner";

const TIMEOUT_MS = 30_000;
// sh moves to the project folder, then runs the command exactly as the config gives it.
const IN_FOLDER = 'cd -- "$1" && exec sh -c "$2"';
const CONTROL_CHARACTER = /\p{Cc}/u;
const EXPECTED = "It should print the token, on one line.";

/**
 * Runs the project's token command through the shell, in the project folder, and returns the one line it prints.
 * What it prints is the token, so no error repeats it: a failure names the command and shows only its stderr.
 */
export async function readToken(
  command: string,
  projectFolder: string,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  let token: string | undefined;
  let hasMoreLines = false;
  const tool = startTool("sh", ["-c", IN_FOLDER, "sh", projectFolder, command], (line) => {
    if (line.trim() === "") return;
    if (token === undefined) token = line.trim();
    else hasMoreLines = true;
  });
  const stop = () => void tool.stop();
  let hasTimedOut = false;
  const timer = setTimeout(() => {
    hasTimedOut = true;
    stop();
  }, TIMEOUT_MS);
  signal?.addEventListener("abort", stop, { once: true });
  const { code, stderr } = await tool.exited;
  clearTimeout(timer);
  signal?.removeEventListener("abort", stop);
  signal?.throwIfAborted();
  const name = `The token command (${command})`;
  if (hasTimedOut) throw new Error(`${name} didn't finish in ${TIMEOUT_MS / 1000} s.`);
  if (code !== 0) throw new Error(`${name} failed${stderr === "" ? "." : `:\n${stderr}`}`);
  if (token === undefined) throw new Error(`${name} printed nothing. ${EXPECTED}`);
  if (hasMoreLines) throw new Error(`${name} printed more than one line. ${EXPECTED}`);
  if (CONTROL_CHARACTER.test(token)) throw new Error(`${name} printed a control character. ${EXPECTED}`);
  return token;
}
