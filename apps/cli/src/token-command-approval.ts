import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { InputClosed, type Terminal, terminalQuestion } from "./person.js";

/** The option that lets the token command run for one run, without asking and without remembering. */
export const ALLOW_TOKEN_COMMAND = "allow-token-command";
const APPROVALS_FILE = "approved-token-commands.json";
const NOT_RUN = "The token command wasn't run, so exploring stopped.";
const NO_TERMINAL = `constellation.json wants to run a command to get a sign-in token, and there's no terminal to ask you first: pass --${ALLOW_TOKEN_COMMAND} to allow it for this run.`;
/** Characters that move the cursor, hide text or reorder it; each is shown as a mark, so a command can't fake the prompt. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const UNPRINTABLE_MARK = "\uFFFD";
/** A run of spaces is shown as one, so padding can't push part of a command out of sight. */
const SPACES = /\p{Zs}+/gu;
/** A longer command can't be read whole at a glance, so the person is never asked to approve it. */
const MAX_LENGTH = 300;
const ANSWERS: ReadonlyMap<string, boolean> = new Map([
  ["y", true],
  ["n", false],
]);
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

const tokenCommandPrompt = (command: string) =>
  `\nThis project's constellation.json wants to run a command to get a sign-in token:\n  ${command.replace(UNPRINTABLE, UNPRINTABLE_MARK).replace(SPACES, " ")}\nRun it? (y/n) `;

const tooLong = (command: string) =>
  `The token command in constellation.json is ${command.length} characters, too long to approve safely (the limit is ${MAX_LENGTH}): move it into a script, or pass --${ALLOW_TOKEN_COMMAND} to allow it for this run.`;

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
  if (command.length > MAX_LENGTH) throw new Error(tooLong(command));
  if (terminal === undefined) throw new Error(NO_TERMINAL);
  if (!(await personApproves(command, terminal, signal))) throw new Error(NOT_RUN);
  await mkdir(cacheFolder, { recursive: true });
  await writeFile(file, `${JSON.stringify({ ...approvals, [folder]: command }, null, 2)}\n`);
}

/** Asks until the answer is y or n; closed input (Ctrl+D) is a no, and Ctrl+C stops with the signal's reason. */
async function personApproves(command: string, terminal: Terminal, signal: AbortSignal): Promise<boolean> {
  const question = terminalQuestion(terminal);
  try {
    for (;;) {
      const answer = ANSWERS.get((await question(tokenCommandPrompt(command), signal)).toLowerCase());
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
