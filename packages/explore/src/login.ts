import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LaunchOptions } from "@codual/runner";
import { z } from "zod";

/** The app's own config file, in its project folder. */
export const CONFIG_FILE = "constellation.json";
/** The variable the app is launched with when a token is configured. */
export const TOKEN_VARIABLE = "CONSTELLATION_AUTH_TOKEN";

const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENV_REFERENCE = /^env:([A-Za-z_][A-Za-z0-9_]*)$/;
const fromEnvironment = z
  .string()
  .regex(
    ENV_REFERENCE,
    'Write "env:NAME": sign-in details are read from the environment, never from the config.',
  );

const loginSchema = z.strictObject({
  /** Test mode: what makes the app skip signing in. */
  launchArguments: z.array(z.string()).optional(),
  environment: z
    .record(z.string().regex(VARIABLE_NAME), z.string())
    .refine((variables) => !(TOKEN_VARIABLE in variables), {
      message: `Don't set ${TOKEN_VARIABLE} here: write token: "env:NAME" so it's read from the environment.`,
    })
    .optional(),
  token: fromEnvironment.optional(),
});
const configSchema = z.strictObject({ login: loginSchema.optional() });
type LoginConfig = z.infer<typeof loginSchema>;

/** How exploring signs in to the app, with the secrets read from the environment. */
export interface Login {
  launch: LaunchOptions;
}

export const NO_LOGIN: Login = { launch: {} };

/** The login set up in the project's config file; none when there is no file. */
export async function readLogin(projectFolder: string, environment: NodeJS.ProcessEnv): Promise<Login> {
  const file = path.join(projectFolder, CONFIG_FILE);
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (text === undefined) return NO_LOGIN;
  const parsed = configSchema.safeParse(parseJson(text));
  if (!parsed.success) throw new Error(`${CONFIG_FILE} isn't valid:\n${describeIssues(parsed.error)}`);
  return resolveLogin(parsed.data.login, environment);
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

export function resolveLogin(config: LoginConfig | undefined, environment: NodeJS.ProcessEnv): Login {
  if (config === undefined) return NO_LOGIN;
  const token = config.token === undefined ? undefined : readVariable(config.token, environment);
  return {
    launch: {
      arguments: config.launchArguments ?? [],
      environment: { ...config.environment, ...(token === undefined ? {} : { [TOKEN_VARIABLE]: token }) },
    },
  };
}

/** The value of the variable `env:NAME` names; the error names the variable only. */
function readVariable(reference: string, environment: NodeJS.ProcessEnv): string {
  const name = ENV_REFERENCE.exec(reference)?.[1] ?? reference;
  const value = environment[name];
  if (value === undefined || value === "") throw new Error(`${name} isn't set in the environment.`);
  return value;
}
