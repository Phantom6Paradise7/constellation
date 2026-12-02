import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { InputClosed, type Terminal, terminalQuestion } from "./person.js";
import { isTooLongToShow, LONGEST_SHOWN, shownCommand } from "./shown-command.js";

/** The option that lets the token command run for one run, without asking and without remembering. */
export const ALLOW_TOKEN_COMMAND = "allow-token-command";
const APPROVALS_FILE = "approved-token-commands.json";
/** The command approved for each project folder, by its real path, as written; a changed command is asked about again. */
const approvalsSchema = z.record(z.string(), z.string());

export interface TokenCommandApproval {
  projectFolder: string;
  /** Where approvals are remembered: Constellation's own folder, never the project, which a stranger may have written. */
  cacheFolder: string;
  isAllowedForThisRun: boolean;
  /** Where the person is asked; without one, a command not yet approved doesn't run. */
  terminal: Terminal | undefined;
  signal: AbortSignal;
}

/**
 * Resolves when the project's token command may run: allowed for this run, approved before for this folder, or
 * approved now by the person, which is remembered. Otherwise it fails, and the command never runs. A command too
 * long to show whole is never asked about.
 */
export async function approveTokenCommand(command: string, approval: TokenCommandApproval): Promise<void> {
  const { projectFolder, cacheFolder, isAllowedForThisRun, terminal, signal } = approval;
  if (isAllowedForThisRun) return;
  const file = path.join(cacheFolder, APPROVALS_FILE);
  const approvals = await readApprovals(file);
  const folder = await realpath(projectFolder);
  if (approvals[folder] === command) return;
  if (isTooLongToShow(command)) throw new Error(tooLong(command));
  if (terminal === undefined) throw new Error(noTerminal());
  if (!(await personApproves(command, terminal, signal))) throw new Error(notRun());
  await mkdir(cacheFolder, { recursive: true });
  await writeFile(file, `${JSON.stringify({ ...approvals, [folder]: command }, null, 2)}\n`);
}

const tooLong = (command: string) =>
  `The token command in constellation.json is ${command.length} characters, too long to approve safely (the limit is ${LONGEST_SHOWN}): move it into a script, or pass --${ALLOW_TOKEN_COMMAND} to allow it for this run.`;

const noTerminal = () =>
  `constellation.json wants to run a command to get a sign-in token, and there's no terminal to ask you first: pass --${ALLOW_TOKEN_COMMAND} to allow it for this run.`;

const notRun = () => "The token command wasn't run, so exploring stopped.";

const question = (command: string) =>
  `\nThis project's constellation.json wants to run a command to get a sign-in token:\n  ${shownCommand(command)}\nRun it? (y/n) `;

const ANSWERS: ReadonlyMap<string, boolean> = new Map([
  ["y", true],
  ["n", false],
]);

/** Asks until the answer is y or n; closed input (Ctrl+D) is a no, and Ctrl+C stops with the signal's reason. */
async function personApproves(command: string, terminal: Terminal, signal: AbortSignal): Promise<boolean> {
  const ask = terminalQuestion(terminal);
  try {
    for (;;) {
      const answer = ANSWERS.get((await ask(question(command), signal)).toLowerCase());
      if (answer !== undefined) return answer;
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof InputClosed) return false;
    throw error;
  }
}

// A file that is missing, or isn't a list of approvals, remembers nothing: the person is asked again.
async function readApprovals(file: string): Promise<Readonly<Record<string, string>>> {
  try {
    return approvalsSchema.parse(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return {};
  }
}
