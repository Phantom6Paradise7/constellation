import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { MAP_FILE, parseMap } from "@codual/constellation-core";
import { describe, expect, it } from "vitest";
import { type ExploreOptions, explore } from "../src/explore.js";
import type { Person } from "../src/person.js";
import { formatSummary } from "../src/summary.js";
import { TOOL_NAMES } from "../src/tools.js";
import { AT_TEN, fakeApp, NO_WAIT, splashPicture, TABLES, tempFolder } from "./helpers/fake-app.js";
import { readTranscript, type ScriptedCall, scriptedAgent, transcriptIn } from "./helpers/scripted-agent.js";

const JOIN_AND_BACK: ScriptedCall[] = [
  { tool: "look" },
  { tool: "tap", args: { element: "Join a table" } },
  { tool: "look" },
  { tool: "back" },
  { tool: "done", args: { reason: "Saw the tables and the join sheet." } },
  { tool: "done", args: { reason: "blocked: the rest needs a real account." } },
];

async function scriptedRun(calls: readonly ScriptedCall[], overrides: Partial<ExploreOptions> = {}) {
  const work = await tempFolder();
  const transcript = transcriptIn(work);
  const mapFolder = overrides.mapFolder ?? path.join(work, ".constellation");
  const result = await explore({
    app: fakeApp(TABLES, "home"),
    appName: "Tables",
    mapFolder,
    agent: scriptedAgent(calls, transcript),
    focus: "everything",
    minutes: 1,
    now: AT_TEN,
    settle: NO_WAIT,
    ...overrides,
  });
  return { result, mapFolder, transcript: await readTranscript(transcript).catch(() => undefined) };
}

describe("explore with a scripted agent over the MCP server", () => {
  it("offers only Constellation's tools and tells the agent how to explore", async () => {
    const { transcript } = await scriptedRun([{ tool: "done", args: { reason: "Nothing to do." } }]);
    expect(transcript?.tools.sort()).toEqual([...TOOL_NAMES].sort());
    expect(transcript?.instruction).toMatch(/Use only the constellation tools/);
    expect(transcript?.instruction).toMatch(/Untried here/);
    expect(transcript?.instruction).toMatch(/don't delete, pay, buy/);
    expect(transcript?.instruction).toMatch(/done is refused while anything is untried .* "blocked:"/);
  });

  it("records the screens and links the agent finds, with the untried list changing after a tap", async () => {
    const { result, transcript } = await scriptedRun(JOIN_AND_BACK);
    const answers = transcript?.answers.map((answer) => answer.text ?? "") ?? [];
    expect(answers[0]).toMatch(/"Tables" \(seen before\)\.\nUntried here: "Join a table", "Settings"\./);
    expect(answers[3]).toMatch(/"Tables" \(seen before\)\.\nUntried here: "Settings"\./);
    expect(answers[4]).toMatch(
      /^Not done: 2 elements on 2 screens are untried, and there is time left\.\nUntried here: "Settings"\./,
    );
    expect(answers[4]).toMatch(/reason starting "blocked:"/);
    expect(result.stop).toEqual({ kind: "done", reason: "blocked: the rest needs a real account." });
    expect(result.map.links.map((link) => link.trigger).sort()).toEqual(["Swipe down", "Tap Join a table"]);
    expect(result.spend).toEqual({ usd: 0.25 });
    expect(formatSummary(result)).toMatch(/2 screens, 2 links, 2 actions, cost \$0\.25\./);
    expect(formatSummary(result)).toMatch(/Tables: untried Settings \(the agent finished first\)/);
  });

  it("writes the same map file for the same exploration", async () => {
    const first = await scriptedRun(JOIN_AND_BACK);
    const second = await scriptedRun(JOIN_AND_BACK);
    const text = await readFile(path.join(first.mapFolder, MAP_FILE), "utf8");
    expect(await readFile(path.join(second.mapFolder, MAP_FILE), "utf8")).toBe(text);
    const images = parseMap(text).screens.map((screen) => screen.states[0]?.image.replace("images/", ""));
    expect((await readdir(path.join(first.mapFolder, "images"))).sort()).toEqual(images.sort());
  });

  it("records the launch screen the app showed before its first screen", async () => {
    const { result } = await scriptedRun([{ tool: "done", args: { reason: "Nothing to do." } }], {
      app: fakeApp(TABLES, "home", await splashPicture()),
    });
    expect(result.map.links.map((link) => `${link.trigger} (${link.kind})`)).toEqual(["App opens (auto)"]);
  });

  it("carries on from the map a run left in the folder", async () => {
    const first = await scriptedRun(JOIN_AND_BACK);
    const { result, transcript } = await scriptedRun(
      [{ tool: "look" }, { tool: "done", args: { reason: "ok" } }],
      {
        mapFolder: first.mapFolder,
      },
    );
    expect(transcript?.answers[0]?.text).toMatch(/Untried here: "Settings"\./);
    expect(result.map.links).toHaveLength(2);
  });

  it("refuses tool calls once exploring has stopped, and tells the agent to call done", async () => {
    const { result, transcript } = await scriptedRun(
      [{ tool: "tap", args: { element: "Join a table" } }, { tool: "back" }, { tool: "look" }],
      { budget: { maxActions: 1, maxActionsWithoutNewScreen: 10 } },
    );
    expect(transcript?.answers[0]?.text).toMatch(
      /Exploring has stopped: The limit on actions was reached\. Call done/,
    );
    expect(result.actions).toBe(1);
    expect(formatSummary(result)).toMatch(/untried Settings \(ran out of actions\)/);
  });

  it("returns a tool's error to the agent as text", async () => {
    const { transcript } = await scriptedRun([
      { tool: "tap", args: { element: "Nowhere" } },
      { tool: "tap", args: { x: 1 } },
      { tool: "done", args: { reason: "ok" } },
    ]);
    expect(transcript?.answers.slice(0, 2)).toMatchObject([
      { isError: true, text: 'Nothing on screen has the id or label "Nowhere".' },
      { isError: true, text: "Pass either element, or both x and y." },
    ]);
  });

  it("doesn't start the agent when the first screen asks to sign in", async () => {
    const { result, transcript } = await scriptedRun(JOIN_AND_BACK, { app: fakeApp(TABLES, "signIn") });
    expect(result.stop).toEqual({ kind: "sign-in" });
    expect(result.skippedSignInUnasked).toBe(true);
    expect(transcript).toBeUndefined();
    expect(result.map.screens).toHaveLength(1);
  });

  it("without a person, skips an optional sign-in screen, types and taps nothing on it, and keeps exploring", async () => {
    const home = {
      title: "Tables",
      controls: [
        { label: "Join a table", opens: "join" },
        { label: "Account", opens: "signIn" },
      ],
    };
    const app = fakeApp({ ...TABLES, home }, "home");
    const { result, transcript } = await scriptedRun(
      [
        { tool: "tap", args: { element: "Account" } },
        { tool: "tap", args: { element: "Password" } },
        { tool: "type", args: { text: "hunter2" } },
        { tool: "back" },
        { tool: "tap", args: { element: "Join a table" } },
        { tool: "done", args: { reason: "blocked: the rest needs a real account." } },
      ],
      { app },
    );
    expect(transcript?.instruction).toMatch(
      /still the sign-in screen, it was skipped: go back, or tap another tab, and explore/,
    );
    const answers = transcript?.answers.map((answer) => answer.text ?? "") ?? [];
    expect(answers[0]).toMatch(/"Sign in" \(new\)\.\nNothing untried here/);
    expect(answers[1]).toMatch(/left to the person/);
    expect(answers[2]).toMatch(/never types on it/);
    expect(answers[3]).toMatch(/"Tables" \(seen before\)\.\nUntried here: "Join a table"\./);
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual([]);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toHaveLength(2);
    expect(result.stop.kind).toBe("done");
    expect(result.skippedSignInUnasked).toBe(true);
    expect(formatSummary(result).split("\n")[2]).toBe(
      "A sign-in screen was skipped: there was no terminal to ask you. Sign in once on the simulator, or set a token in constellation.json, then explore again.",
    );
    expect(formatSummary({ ...result, skippedSignInUnasked: false })).not.toMatch(
      /sign-in screen was skipped/,
    );
    expect(result.map.screens.map((screen) => screen.name).sort()).toEqual([
      "Join a table",
      "Sign in",
      "Tables",
    ]);
  });

  it("passes the agent's one-line question to the person and returns their answer", async () => {
    const person: Person = { signIn: async () => "stop", ask: async () => "Use the guest plan." };
    const { transcript } = await scriptedRun(
      [
        { tool: "ask", args: { question: "Which plan should I pick?" } },
        { tool: "ask", args: { question: "Which plan?\u001b[2J" } },
        { tool: "done", args: { reason: "blocked: nothing else" } },
      ],
      { person },
    );
    expect(transcript?.answers[0]).toMatchObject({ text: "The person answered: Use the guest plan." });
    expect(transcript?.answers[1]?.isError).toBe(true);
  });

  it("records the launch screen before the person signs in, leading to the sign-in screen", async () => {
    const app = fakeApp(TABLES, "signIn", await splashPicture());
    const person: Person = {
      signIn: async () => {
        app.show("home");
        return "signed-in";
      },
      ask: async () => "",
    };
    const { result } = await scriptedRun([{ tool: "done", args: { reason: "blocked: nothing else" } }], {
      app,
      person,
    });
    const names = new Map(result.map.screens.map((screen) => [screen.id, screen.name]));
    expect(
      result.map.links.map(({ from, to, trigger }) => [names.get(from), names.get(to), trigger]),
    ).toEqual([
      ["Splash", "Sign in", "App opens"],
      ["Sign in", "Tables", "Sign in yourself"],
    ]);
  });

  it("keeps the map found so far when stopped while waiting for the person to sign in", async () => {
    const stop = new AbortController();
    const person: Person = {
      signIn: (signal) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () => resolve("stop"));
          stop.abort();
        }),
      ask: async () => "",
    };
    const { result, mapFolder } = await scriptedRun(JOIN_AND_BACK, {
      app: fakeApp(TABLES, "signIn"),
      person,
      signal: stop.signal,
    });
    expect(result.stop).toEqual({ kind: "interrupted" });
    const saved = parseMap(await readFile(path.join(mapFolder, MAP_FILE), "utf8"));
    expect(saved.screens.map((screen) => screen.name)).toEqual(["Sign in"]);
  });

  it("stops at the time limit", async () => {
    const { result } = await scriptedRun([{ tool: "look" }], { minutes: 0 });
    expect(result.stop).toEqual({ kind: "time-up" });
  });
});
