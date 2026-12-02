import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LaunchOptions, OpenOptions } from "@codual/runner";
import { z } from "zod";
import { readToken } from "./token-command.js";

/** The app's own config file, in its project folder. */
export const CONFIG_FILE = "constellation.json";
/** The variable the app is launched with when a token is configured. */
export const TOKEN_VARIABLE = "CONSTELLATION_AUTH_TOKEN";

const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const NOT_BLANK = /\S/;
const ENV_REFERENCE = /^env:([A-Za-z_][A-Za-z0-9_]*)$/;
const fromEnvironment = z
  .string()
  .regex(
    ENV_REFERENCE,
    'Write "env:NAME": sign-in details are read from the environment, never from the config.',
  );

const loginFields = z.strictObject({
  /** Test mode: what makes the app skip signing in. */
  launchArguments: z.array(z.string()).optional(),
  environment: z
    .record(z.string().regex(VARIABLE_NAME), z.string())
    .refine((variables) => !(TOKEN_VARIABLE in variables), {
      message: `Don't set ${TOKEN_VARIABLE} here: write token: "env:NAME" so it's read from the environment.`,
    })
    .optional(),
  token: fromEnvironment.optional(),
  /** A shell command of the project's own that prints a fresh token. */
  tokenCommand: z.string().regex(NOT_BLANK, "Write the command that prints the token.").optional(),
});
const loginSchema = loginFields.refine(
  (login) => login.token === undefined || login.tokenCommand === undefined,
  { message: "Give token or tokenCommand, not both." },
);
const configSchema = z.strictObject({ login: loginSchema.optional() });
type LoginConfig = z.infer<typeof loginSchema>;

/** How exploring signs in to the app, with the token read from the environment or printed by a command. */
export interface Login {
  /** What the app is launched with; with a token command, a function that runs it for a fresh token each launch. */
  launch: NonNullable<OpenOptions["launch"]>;
  /** The variables that hold sign-in secrets: the app's token, and any the project's config file reads. */
  secretVariables: readonly string[];
}

export const NO_LOGIN: Login = { launch: {}, secretVariables: [TOKEN_VARIABLE] };

/** Resolves when the project's token command, given as written, may run; rejects with why it may not. */
export type ApproveTokenCommand = (command: string) => Promise<void>;

/**
 * The login set up in the project's config file; none when there is no file. A token command is the project's own
 * shell command, so it is approved here first, once and before anything is built, and never runs otherwise.
 */
export async function readLogin(
  projectFolder: string,
  environment: NodeJS.ProcessEnv,
  approveTokenCommand: ApproveTokenCommand,
): Promise<Login> {
  const config = await readConfig(projectFolder);
  if (config === undefined) return NO_LOGIN;
  const { token, tokenCommand } = config;
  if (tokenCommand === undefined) {
    const value = token === undefined ? undefined : readVariable(token, environment);
    return { launch: launchWith(config, value), secretVariables: secretVariables(config) };
  }
  await approveTokenCommand(tokenCommand);
  const launch = async (signal?: AbortSignal) =>
    launchWith(config, await readToken(tokenCommand, projectFolder, signal));
  return { launch, secretVariables: secretVariables(config) };
}

/** The login's secret variables, whether or not they are set. */
export async function readSecretVariables(projectFolder: string): Promise<readonly string[]> {
  return secretVariables(await readConfig(projectFolder));
}

const secretVariables = (config: LoginConfig | undefined) =>
  config?.token === undefined ? [TOKEN_VARIABLE] : [TOKEN_VARIABLE, referencedName(config.token)];

async function readConfig(projectFolder: string): Promise<LoginConfig | undefined> {
  const file = path.join(projectFolder, CONFIG_FILE);
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (text === undefined) return undefined;
  const parsed = configSchema.safeParse(parseJson(text));
  if (!parsed.success) throw new Error(`${CONFIG_FILE} isn't valid:\n${describeIssues(parsed.error)}`);
  return parsed.data.login;
}

// Parse and schema errors can quote the config, and the config may hold a secret: name places, never content.
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const line = error instanceof Error ? /\(line (\d+) column \d+\)/.exec(error.message)?.[1] : undefined;
    throw new Error(`${CONFIG_FILE} isn't valid JSON${line === undefined ? "" : ` (line ${line})`}.`);
  }
}

function describeIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `- ${fieldPath(issue)}: ${issueMessage(issue)}`).join("\n");
}

/** Record keys and unknown keys are written by the user, so they are left out of the path. */
function fieldPath(issue: z.core.$ZodIssue): string {
  const path = issue.code === "invalid_key" ? issue.path.slice(0, -1) : issue.path;
  return path.length === 0 ? "(top level)" : path.map(String).join(".");
}

function issueMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "unrecognized_keys") return "has a field it doesn't know";
  if (issue.code === "invalid_key") return "has a variable name that isn't valid";
  return issue.message;
}

function launchWith(config: LoginConfig, token: string | undefined): LaunchOptions {
  return {
    arguments: config.launchArguments ?? [],
    environment: { ...config.environment, ...(token === undefined ? {} : { [TOKEN_VARIABLE]: token }) },
  };
}

/** The NAME in `env:NAME`. */
const referencedName = (reference: string) => ENV_REFERENCE.exec(reference)?.[1] ?? reference;

/** The value of the variable `env:NAME` names; the error names the variable only. */
function readVariable(reference: string, environment: NodeJS.ProcessEnv): string {
  const name = referencedName(reference);
  const value = environment[name];
  if (value === undefined || value === "") throw new Error(`${name} isn't set in the environment.`);
  return value;
}
