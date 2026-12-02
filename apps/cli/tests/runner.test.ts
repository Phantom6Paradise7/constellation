import { writeFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRunner, type OpenOptions } from "@codual/runner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { explore } from "../src/explore.js";
import { run } from "../src/run.js";

vi.mock("@codual/runner", { spy: true });

const CONFIG = "constellation.json";
const folders: string[] = [];
const openApp = vi.fn(async (_folder: string, _options?: OpenOptions) => {
  throw new Error("Nothing is built here.");
});
const fakeRunner = { simulatorName: "Codual Test iPhone", openSimulator: vi.fn(), openApp };

// No test may reach the real runner, which would use Constellation's simulator.
beforeEach(() => {
  vi.mocked(createRunner).mockReturnValue(fakeRunner);
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  openApp.mockClear();
  vi.mocked(createRunner).mockReset();
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true })));
});

const configWith = (token: string) => JSON.stringify({ login: { token } });

async function projectWithConfig(config: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-test-"));
  folders.push(folder);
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
  await expect(explore([folder])).rejects.toThrow(new Error("Nothing is built here."));
  expect(launched).toMatchObject({ environment: { CONSTELLATION_AUTH_TOKEN: "hunter2-token" } });
  const files = await readdir(folder, { recursive: true });
  const texts = await Promise.all(files.map((file) => readFile(path.join(folder, file), "utf8")));
  const written = [...vi.mocked(process.stdout.write).mock.calls, ...stderr.mock.calls, texts];
  expect(JSON.stringify(written)).not.toContain("hunter2-token");
  expect(Object.values(process.env)).not.toContain("hunter2-token");
});

it("run doesn't build with both a token variable and a token command", async () => {
  const config = JSON.stringify({ login: { token: "env:MY_TOKEN", tokenCommand: "./token.sh" } });
  await expect(run([await projectWithConfig(config)])).rejects.toThrow(
    "constellation.json isn't valid:\n- login: Give token or tokenCommand, not both.",
  );
  expect(createRunner).not.toHaveBeenCalled();
});
