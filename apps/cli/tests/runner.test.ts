import { writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRunner } from "@codual/runner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { explore } from "../src/explore.js";
import { run } from "../src/run.js";

vi.mock("@codual/runner", { spy: true });

const CONFIG = "constellation.json";
const folders: string[] = [];
const openApp = vi.fn(async () => {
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

async function projectWithToken(token: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-test-"));
  folders.push(folder);
  await writeFile(path.join(folder, CONFIG), configWith(token));
  return folder;
}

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
