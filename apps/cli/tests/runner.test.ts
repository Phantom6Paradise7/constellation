import { writeFileSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { serveMap } from "@codual/constellation-server";
import { createRunner, type OpenOptions } from "@codual/runner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { check } from "../src/check.js";
import { explore } from "../src/explore.js";
import { map } from "../src/map.js";
import { errorMessage, HELP } from "../src/reply.js";
import { run } from "../src/run.js";

vi.mock("@codual/runner", { spy: true });
vi.mock("@codual/constellation-server", { spy: true });

const CONFIG = "constellation.json";
const folders: string[] = [];
const openApp = vi.fn(async (_folder: string, _options?: OpenOptions) => {
  throw new Error("Nothing is built here.");
});
const fakeRunner = {
  deviceName: "Codual Test iPhone",
  simulatorName: "Codual Test iPhone",
  findApp: vi.fn(),
  openDevice: vi.fn(),
  openSimulator: vi.fn(),
  openApp,
};

async function tempFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-test-"));
  folders.push(folder);
  return folder;
}

/** A PATH with a stand-in `claude` first, so exploring finds its agent whatever this machine has installed. */
async function pathWithAgent(): Promise<string> {
  const bin = await tempFolder();
  await writeFile(path.join(bin, "claude"), "");
  await chmod(path.join(bin, "claude"), 0o755);
  return `${bin}${path.delimiter}${process.env.PATH}`;
}

// No test may reach the real runner, which would use Constellation's simulator.
beforeEach(async () => {
  vi.stubEnv("PATH", await pathWithAgent());
  vi.stubEnv("CONSTELLATION_CACHE_DIR", await tempFolder());
  vi.mocked(createRunner).mockReturnValue(fakeRunner);
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  openApp.mockClear();
  vi.mocked(createRunner).mockReset();
  vi.mocked(serveMap).mockReset();
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true })));
});

const configWith = (token: string) => JSON.stringify({ login: { token } });

async function projectWithConfig(config: string): Promise<string> {
  const folder = await tempFolder();
  await writeFile(path.join(folder, CONFIG), config);
  return folder;
}

const projectWithToken = (token: string) => projectWithConfig(configWith(token));

it.each([
  ["run", run],
  ["explore", explore],
])("%s keeps the secrets the app's config reads out of its builds", async (_name, command) => {
  vi.stubEnv("MY_TOKEN", "token-value");
  await expect(command([await projectWithToken("env:MY_TOKEN")])).rejects.toThrow("Nothing is built here.");
  expect(createRunner).toHaveBeenCalledWith(
    expect.objectContaining({ secretVariables: ["CONSTELLATION_AUTH_TOKEN", "MY_TOKEN"] }),
  );
});

it("explore launches with the config it took the secret names from, even if it's edited since", async () => {
  vi.stubEnv("MY_TOKEN", "token-value");
  vi.stubEnv("LATER_TOKEN", "later-value");
  const folder = await projectWithToken("env:MY_TOKEN");
  vi.mocked(createRunner).mockImplementation(() => {
    writeFileSync(path.join(folder, CONFIG), configWith("env:LATER_TOKEN"));
    return fakeRunner;
  });
  await expect(explore([folder])).rejects.toThrow("Nothing is built here.");
  const launch = expect.objectContaining({ environment: { CONSTELLATION_AUTH_TOKEN: "token-value" } });
  expect(openApp).toHaveBeenCalledWith(folder, expect.objectContaining({ launch }));
});

it("run doesn't build with a config it can't read secret names from, and says which field is wrong", async () => {
  const folder = await projectWithToken("hunter2-literal");
  await expect(run([folder])).rejects.toThrow(
    'constellation.json isn\'t valid:\n- login.token: Write "env:NAME"',
  );
  expect(createRunner).not.toHaveBeenCalled();
});

it("explore gives the app a token command's token, and nothing else: no output, error, file or variable", async () => {
  // Printed in two parts, so the token is in no file unless Constellation writes it.
  const tokenCommand = "printf 'hunter2-%s\\n' token";
  const folder = await projectWithConfig(JSON.stringify({ login: { tokenCommand } }));
  let launched: unknown;
  openApp.mockImplementationOnce(async (_folder, options) => {
    launched = typeof options?.launch === "function" ? await options.launch() : options?.launch;
    throw new Error("Nothing is built here.");
  });
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await expect(explore([folder, "--allow-token-command"])).rejects.toThrow(
    new Error("Nothing is built here."),
  );
  expect(launched).toMatchObject({ environment: { CONSTELLATION_AUTH_TOKEN: "hunter2-token" } });
  const files = await readdir(folder, { recursive: true });
  const texts = await Promise.all(files.map((file) => readFile(path.join(folder, file), "utf8")));
  const written = [...vi.mocked(process.stdout.write).mock.calls, ...stderr.mock.calls, texts];
  expect(JSON.stringify(written)).not.toContain("hunter2-token");
  expect(Object.values(process.env)).not.toContain("hunter2-token");
});

it("explore without a terminal doesn't run a token command it wasn't allowed to, and builds nothing", async () => {
  const folder = await projectWithConfig(JSON.stringify({ login: { tokenCommand: "touch ran" } }));
  await expect(explore([folder])).rejects.toThrow(
    new Error(
      "constellation.json wants to run a command to get a sign-in token, and there's no terminal to ask you first: pass --allow-token-command to allow it for this run.",
    ),
  );
  expect(createRunner).not.toHaveBeenCalled();
  expect(await readdir(folder)).toEqual([CONFIG]);
});

it("run doesn't build with both a token variable and a token command", async () => {
  const config = JSON.stringify({ login: { token: "env:MY_TOKEN", tokenCommand: "./token.sh" } });
  await expect(run([await projectWithConfig(config)])).rejects.toThrow(
    "constellation.json isn't valid:\n- login: Give token or tokenCommand, not both.",
  );
  expect(createRunner).not.toHaveBeenCalled();
});

it.each([
  [["--agent", "gpt"], "--agent must be claude or codex."],
  [["--focus", "all"], "--focus must be everything, journey or edges."],
  [["--minutes", "soon"], "--minutes must be a number above 0, up to 240."],
  [["--minutes", "0"], "--minutes must be a number above 0, up to 240."],
  [["--minutes", "241"], "--minutes must be a number above 0, up to 240."],
])("explore %j says what the option takes, and builds nothing", async (args, message) => {
  await expect(explore(args)).rejects.toThrow(new Error(message));
  expect(createRunner).not.toHaveBeenCalled();
});

it("explore says the agent isn't installed before building anything", async () => {
  vi.stubEnv("PATH", await tempFolder());
  await expect(explore([await tempFolder()])).rejects.toThrow(
    new Error(
      "claude isn't installed, or isn't on your PATH. Install it, or choose another agent with --agent.",
    ),
  );
  expect(createRunner).not.toHaveBeenCalled();
});

it("map shows the map in --out, or else the one in the project", async () => {
  vi.mocked(serveMap).mockRejectedValue(new Error("Nothing is served here."));
  const folder = await tempFolder();
  const elsewhere = await tempFolder();
  await expect(map([folder])).rejects.toThrow("Nothing is served here.");
  await expect(map([folder, "--out", elsewhere])).rejects.toThrow("Nothing is served here.");
  const mapFolders = vi.mocked(serveMap).mock.calls.map(([options]) => options.mapFolder);
  expect(mapFolders).toEqual([path.join(folder, ".constellation"), elsewhere]);
});

it.each([
  ["run", run],
  ["explore", explore],
  ["check", check],
  ["map", map],
])(
  "%s says there's no folder where none is, as it was typed, before anything else",
  async (_name, command) => {
    vi.stubEnv("PATH", await tempFolder());
    await expect(command(["./no-such-app"])).rejects.toThrow(
      new Error("There's no folder at ./no-such-app."),
    );
    expect(createRunner).not.toHaveBeenCalled();
    expect(serveMap).not.toHaveBeenCalled();
  },
);

it("constellation run --help shows the help instead of running", async () => {
  const argv = process.argv;
  process.argv = ["node", "constellation", "run", "--help"];
  try {
    await import("../src/cli.js");
  } finally {
    process.argv = argv;
  }
  expect(process.stdout.write).toHaveBeenCalledWith(`${HELP}\n`);
  expect(createRunner).not.toHaveBeenCalled();
});

it("explore doesn't take a folder named like the agent for the agent", async () => {
  const bin = await tempFolder();
  await mkdir(path.join(bin, "claude"));
  vi.stubEnv("PATH", bin);
  await expect(explore([await tempFolder()])).rejects.toThrow(/claude isn't installed/);
});

it("run says a folder it may not look into can't be read, not that it isn't there", async () => {
  const locked = await tempFolder();
  await mkdir(path.join(locked, "app"));
  await chmod(locked, 0o000);
  try {
    await expect(run([path.join(locked, "app")])).rejects.toThrow(
      /^The folder at .*app can't be read\. Check/,
    );
  } finally {
    await chmod(locked, 0o700);
  }
});

it.each([
  [["--bogus"], "Unknown option --bogus. Run constellation --help to see the options."],
  [["--minutes"], "--minutes needs a value. Run constellation --help to see the options."],
  [
    ["--minutes", "--agent", "codex"],
    "--minutes needs a value. Run constellation --help to see the options.",
  ],
])("explore %j fails with one plain sentence", async (args, message) => {
  const error: unknown = await explore(args).catch((thrown: unknown) => thrown);
  expect(errorMessage(error)).toBe(message);
});
