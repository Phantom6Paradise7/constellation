import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIG_FILE, readLogin, readSecretVariables } from "../src/login.js";
import { tempFolder } from "./helpers/fake-app.js";

const ENVIRONMENT = {
  CONSTELLATION_AUTH_TOKEN: "token-abc",
};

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

describe("readSecretVariables", () => {
  it("names the app's token variable and the one the config reads, whether or not they are set", async () => {
    expect(await readSecretVariables(await tempFolder())).toEqual(["CONSTELLATION_AUTH_TOKEN"]);
    const folder = await projectWith({ login: { token: "env:MY_TOKEN" } });
    expect(await readSecretVariables(folder)).toEqual(["CONSTELLATION_AUTH_TOKEN", "MY_TOKEN"]);
  });
});
