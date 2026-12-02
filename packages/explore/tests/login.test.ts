import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIG_FILE, type Login, readLogin as readLoginAsking, readSecretVariables } from "../src/login.js";
import { tempFolder } from "./helpers/fake-app.js";

const ENVIRONMENT = {
  CONSTELLATION_AUTH_TOKEN: "token-abc",
};

/** Reads the login with its token command approved. */
const readLogin = (projectFolder: string, environment: NodeJS.ProcessEnv) =>
  readLoginAsking(projectFolder, environment, async () => undefined);

async function projectWithText(text: string): Promise<string> {
  const folder = await tempFolder();
  await writeFile(path.join(folder, CONFIG_FILE), text);
  return folder;
}

async function projectWith(config: unknown): Promise<string> {
  return projectWithText(JSON.stringify(config));
}

describe("readLogin", () => {
  it("has no login without a config file", async () => {
    expect(await readLogin(await tempFolder(), ENVIRONMENT)).toEqual({
      launch: {},
      secretVariables: ["CONSTELLATION_AUTH_TOKEN"],
    });
  });

  it("launches with the test mode, and passes a token as CONSTELLATION_AUTH_TOKEN", async () => {
    const testMode = await projectWith({
      login: { launchArguments: ["-skipSignIn"], environment: { UITEST: "1" } },
    });
    expect(await readLogin(testMode, ENVIRONMENT)).toMatchObject({
      launch: { arguments: ["-skipSignIn"], environment: { UITEST: "1" } },
    });
    const token = await projectWith({ login: { token: "env:CONSTELLATION_AUTH_TOKEN" } });
    expect(await readLogin(token, ENVIRONMENT)).toMatchObject({
      launch: { environment: { CONSTELLATION_AUTH_TOKEN: "token-abc" } },
    });
  });

  it("refuses a token written in the config, without repeating it", async () => {
    const folder = await projectWith({ login: { token: "hunter2-literal" } });
    const refusal = readLogin(folder, ENVIRONMENT);
    await expect(refusal).rejects.toThrow(/read from the environment/);
    await expect(refusal).rejects.not.toThrow(/hunter2-literal/);
  });

  it("names a missing variable, never a value", async () => {
    const folder = await projectWith({ login: { token: "env:MISSING_TOKEN" } });
    await expect(readLogin(folder, ENVIRONMENT)).rejects.toThrow(
      "MISSING_TOKEN isn't set in the environment.",
    );
  });

  it("refuses a config that isn't JSON, without quoting it", async () => {
    const folder = await projectWithText('{"token":hunter2-literal}');
    const refusal = readLogin(folder, ENVIRONMENT);
    await expect(refusal).rejects.toThrow(`${CONFIG_FILE} isn't valid JSON`);
    await expect(refusal).rejects.not.toThrow(/hunter2/);
  });

  it("names the line of a JSON mistake", async () => {
    const folder = await projectWithText('{\n  "login": {},\n}');
    await expect(readLogin(folder, ENVIRONMENT)).rejects.toThrow(`${CONFIG_FILE} isn't valid JSON (line 3).`);
  });

  it("names the field of a schema mistake, never the keys or values written", async () => {
    const folder = await projectWith({
      login: { hunter2: "secret", environment: { "hunter2-key": "secret" }, token: 7 },
    });
    const refusal = readLogin(folder, ENVIRONMENT);
    await expect(refusal).rejects.toThrow(/- login: has a field it doesn't know/);
    await expect(refusal).rejects.toThrow(/- login\.environment: has a variable name that isn't valid/);
    await expect(refusal).rejects.toThrow(/- login\.token: /);
    await expect(refusal).rejects.not.toThrow(/hunter2|secret/);
  });

  it("refuses the token variable set as a literal in the environment", async () => {
    const folder = await projectWith({
      login: { environment: { CONSTELLATION_AUTH_TOKEN: "hunter2-literal" } },
    });
    const refusal = readLogin(folder, ENVIRONMENT);
    await expect(refusal).rejects.toThrow(
      /login\.environment: Don't set CONSTELLATION_AUTH_TOKEN here: write token: "env:NAME"/,
    );
    await expect(refusal).rejects.not.toThrow(/hunter2/);
  });
});

describe("a token command", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Prints token-1, then token-2, counting its runs in a file beside it.
  const COUNTING_SCRIPT = `const fs = require("node:fs");
fs.appendFileSync("runs", "x");
console.log("token-" + fs.readFileSync("runs", "utf8").length);`;

  /** A project whose token command is the shell script `script`. */
  async function projectWithScript(script: string): Promise<string> {
    const folder = await projectWith({ login: { tokenCommand: "sh token.sh" } });
    await writeFile(path.join(folder, "token.sh"), script);
    return folder;
  }

  /** The options the runner launches the app with, made the way it makes them. */
  const launchOptions = async ({ launch }: Login, signal?: AbortSignal) =>
    typeof launch === "function" ? launch(signal) : launch;

  it("runs in the project folder at each launch, not before, and passes the line it prints as the token", async () => {
    const folder = await projectWith({
      login: { environment: { UITEST: "1" }, tokenCommand: "node count.cjs" },
    });
    await writeFile(path.join(folder, "count.cjs"), COUNTING_SCRIPT);
    const login = await readLogin(folder, ENVIRONMENT);
    await expect(readFile(path.join(folder, "runs"))).rejects.toThrow(/ENOENT/);
    expect(await launchOptions(login)).toEqual({
      arguments: [],
      environment: { UITEST: "1", CONSTELLATION_AUTH_TOKEN: "token-1" },
    });
    expect(await launchOptions(login)).toMatchObject({
      environment: { CONSTELLATION_AUTH_TOKEN: "token-2" },
    });
    expect(login.secretVariables).toEqual(["CONSTELLATION_AUTH_TOKEN"]);
  });

  it("asks to approve the command as written when the login is read, and never runs one that is refused", async () => {
    const folder = await projectWith({ login: { tokenCommand: "node count.cjs" } });
    await writeFile(path.join(folder, "count.cjs"), COUNTING_SCRIPT);
    const refuse = vi.fn(async () => {
      throw new Error("Not approved.");
    });
    await expect(readLoginAsking(folder, ENVIRONMENT, refuse)).rejects.toThrow("Not approved.");
    expect(refuse.mock.calls).toEqual([["node count.cjs"]]);
    await expect(readFile(path.join(folder, "runs"))).rejects.toThrow(/ENOENT/);
  });

  it("trims the line, and goes through the shell as written", async () => {
    const folder = await projectWith({ login: { tokenCommand: "echo && echo '  token' | sed s/$/-abc/" } });
    expect(await launchOptions(await readLogin(folder, ENVIRONMENT))).toMatchObject({
      environment: { CONSTELLATION_AUTH_TOKEN: "token-abc" },
    });
  });

  it.each([
    ["fails", "echo hunter2-token\necho 'No network.' >&2\nexit 3", "failed:\nNo network."],
    ["fails silently", "echo hunter2-token\nexit 3", "failed."],
    [
      "prints nothing",
      "echo hunter2-token >/dev/null",
      "printed nothing. It should print the token, on one line.",
    ],
    [
      "prints a control character",
      "printf 'hunter2\\0-token\\n'",
      "printed a control character. It should print the token, on one line.",
    ],
    [
      "prints two lines",
      "echo hunter2-token\necho hunter2-more",
      "printed more than one line. It should print the token, on one line.",
    ],
  ])("stops when the command %s, naming it and never what it printed", async (_name, script, message) => {
    const launching = launchOptions(await readLogin(await projectWithScript(script), ENVIRONMENT));
    await expect(launching).rejects.toThrow(new Error(`The token command (sh token.sh) ${message}`));
  });

  it("stops a command that hasn't finished after 30 seconds", async () => {
    const login = await readLogin(await projectWithScript("sleep 600"), ENVIRONMENT);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const launching = launchOptions(login);
    const refusal = expect(launching).rejects.toThrow(
      "The token command (sh token.sh) didn't finish in 30 s.",
    );
    await vi.advanceTimersByTimeAsync(30_000);
    await refusal;
  });

  it("stops the command when exploring is stopped", async () => {
    const login = await readLogin(await projectWithScript("sleep 600"), ENVIRONMENT);
    const stop = new AbortController();
    const launching = launchOptions(login, stop.signal);
    stop.abort(new Error("Stopped."));
    await expect(launching).rejects.toThrow("Stopped.");
  });

  it("refuses a blank token command", async () => {
    const folder = await projectWith({ login: { tokenCommand: " " } });
    await expect(readLogin(folder, ENVIRONMENT)).rejects.toThrow(
      `${CONFIG_FILE} isn't valid:\n- login.tokenCommand: Write the command that prints the token.`,
    );
  });

  it("refuses a config with both a token variable and a token command", async () => {
    const folder = await projectWith({
      login: { token: "env:CONSTELLATION_AUTH_TOKEN", tokenCommand: "sh token.sh" },
    });
    const refusal = `${CONFIG_FILE} isn't valid:\n- login: Give token or tokenCommand, not both.`;
    await expect(readLogin(folder, ENVIRONMENT)).rejects.toThrow(refusal);
    await expect(readSecretVariables(folder)).rejects.toThrow(refusal);
  });
});

describe("readSecretVariables", () => {
  it("names the app's token variable and the one the config reads, whether or not they are set", async () => {
    expect(await readSecretVariables(await tempFolder())).toEqual(["CONSTELLATION_AUTH_TOKEN"]);
    const folder = await projectWith({ login: { token: "env:MY_TOKEN" } });
    expect(await readSecretVariables(folder)).toEqual(["CONSTELLATION_AUTH_TOKEN", "MY_TOKEN"]);
  });
});
