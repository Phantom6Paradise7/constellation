import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIG_FILE, NO_LOGIN, readLogin } from "../src/login.js";
import { tempFolder } from "./helpers/fake-app.js";

const ENVIRONMENT = {
  CONSTELLATION_AUTH_TOKEN: "token-abc",
};

async function projectWith(config: unknown): Promise<string> {
  const folder = await tempFolder();
  await writeFile(path.join(folder, CONFIG_FILE), JSON.stringify(config));
  return folder;
}

describe("readLogin", () => {
  it("has no login without a config file", async () => {
    expect(await readLogin(await tempFolder(), ENVIRONMENT)).toEqual(NO_LOGIN);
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
});
