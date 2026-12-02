import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import { Exploration } from "../src/exploration.js";
import type { Person, SignInAnswer } from "../src/person.js";
import { AT_TEN, type FakeScreen, fakeApp, NO_WAIT, TABLES, tempFolder } from "./helpers/fake-app.js";

const SCREENS: Readonly<Record<string, FakeScreen>> = {
  ...TABLES,
  home: { title: "Tables", controls: [{ label: "Account", opens: "signIn" }] },
  signIn: {
    title: "Sign in",
    controls: [
      { label: "Email", role: "textField" },
      { label: "Password", role: "secureTextField" },
      { label: "Continue" },
    ],
  },
  account: { title: "Account", controls: [{ label: "Notifications" }] },
};

const FIELDS = [
  { label: "Email", role: "textField" },
  { label: "Password", role: "secureTextField" },
  { label: "Continue" },
];
/** A home screen that opens sign-in, with something else left to explore. */
const HOME = { title: "Tables", controls: [{ label: "Account", opens: "signIn" }, { label: "Help" }] };

/** A person who answers `answers` in turn, each once the test lets them. */
function scriptedPerson(answers: SignInAnswer[]) {
  const asked: string[] = [];
  const waiting: (() => void)[] = [];
  const person: Person = {
    signIn: async () => {
      asked.push("sign in");
      await new Promise<void>((resolve) => waiting.push(resolve));
      return answers.shift() ?? "stop";
    },
    ask: async (question) => {
      asked.push(question);
      return "Use the guest plan.";
    },
  };
  /** Lets the person answer the sign-in they are asked next. */
  const answer = async () => {
    await vi.waitFor(() => expect(waiting).not.toHaveLength(0));
    waiting.shift()?.();
  };
  return { person, asked, answer };
}

async function exploring(start: string, person?: Person, screens = SCREENS) {
  const app = fakeApp(screens, start);
  const exploration = new Exploration({
    app,
    appName: "Tables",
    mapFolder: await tempFolder(),
    budget: { maxActions: 50, maxActionsWithoutNewScreen: 10 },
    now: AT_TEN,
    settle: NO_WAIT,
    person,
  });
  return { app, exploration };
}

describe("signing in", () => {
  it("waits at a password field, reading and capturing nothing, until the person signs in", async () => {
    const signingIn = scriptedPerson(["signed-in"]);
    const { app, exploration } = await exploring("home", signingIn.person);
    const home = await exploration.look();
    const tapped = exploration.tap({ element: "Account" });
    await vi.waitFor(() => expect(signingIn.asked).toEqual(["sign in"]));
    const callsWhileWaiting = [...app.calls];
    await delay(20);
    expect(app.calls).toEqual(callsWhileWaiting);
    app.show("account");
    await signingIn.answer();
    const after = await tapped;
    expect(after.screen.name).toBe("Account");
    expect(after.stop).toBeUndefined();
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual([]);
    expect(app.calls.slice(callsWhileWaiting.length)).toEqual(["screenshot"]);
    const signIn = exploration.map().screens.find((screen) => screen.name === "Sign in");
    expect(exploration.map().links.map(({ from, to, trigger }) => [from, to, trigger])).toEqual([
      [home.screen.id, signIn?.id, "Tap Account"],
      [signIn?.id, after.screen.id, "Sign in yourself"],
    ]);
    expect(exploration.untriedLeft).toEqual({ elements: 1, screens: 1 });
  });

  it("types nothing that follows a return or tab, which could reach the next field", async () => {
    const { app, exploration } = await exploring("home");
    for (const text of ["a@b.c\nabc", "a@b.c\tabc", "a@b.c\r\n"]) {
      await expect(exploration.type(text)).rejects.toThrow(/nothing may follow a return or tab/);
    }
    await exploration.type("a@b.c\n");
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual(["type a@b.c\n"]);
    exploration.finish({ kind: "all-tried" });
    await expect(exploration.type("a@b.c\nabc")).rejects.toThrow(/nothing may follow a return or tab/);
  });

  it("never types once the app has moved to a password field since the last look", async () => {
    const { app, exploration } = await exploring("home");
    await exploration.look();
    app.show("signIn");
    await expect(exploration.type("secret")).rejects.toThrow(/never types on it/);
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual([]);
  });

  it("asks again when the screen still asks for a password", async () => {
    const signingIn = scriptedPerson(["signed-in", "skip"]);
    const { exploration } = await exploring("signIn", signingIn.person);
    const looked = exploration.look();
    await signingIn.answer();
    await signingIn.answer();
    expect((await looked).screen.name).toBe("Sign in");
    expect(signingIn.asked).toEqual(["sign in", "sign in"]);
  });

  it("skips the screen: nothing on it is tried, it isn't asked about again, and nothing is typed on it", async () => {
    const signingIn = scriptedPerson(["skip"]);
    const { app, exploration } = await exploring("signIn", signingIn.person);
    const looked = exploration.look();
    await signingIn.answer();
    const skipped = await looked;
    expect(skipped.stop).toBeUndefined();
    expect(skipped.tappables).toEqual([]);
    expect(exploration.untriedLeft).toEqual({ elements: 0, screens: 0 });
    await expect(exploration.type("secret")).rejects.toThrow(/never types on it/);
    await expect(exploration.tap({ element: "Email" })).rejects.toThrow(/left to the person/);
    await exploration.look();
    expect(app.calls.filter((call) => call.startsWith("type"))).toEqual([]);
    expect(signingIn.asked).toEqual(["sign in"]);
  });

  it.each([
    ["the navigation bar's trailing Cancel", { barButton: { label: "Cancel", opens: "home" } }],
    ["its own close button", { controls: [...FIELDS, { label: "close", opens: "home" }] }],
  ])("without a person, skips the screen and goes back from it by %s", async (_name, signIn) => {
    const screens = { ...SCREENS, home: HOME, signIn: { title: "Sign in", controls: FIELDS, ...signIn } };
    const { app, exploration } = await exploring("home", undefined, screens);
    expect(await exploration.tap({ element: "Account" })).toMatchObject({ stop: undefined, tappables: [] });
    expect(exploration.skippedSignInUnasked).toBe(true);
    await expect(exploration.tap({ element: "Email" })).rejects.toThrow(/left to the person/);
    expect(await exploration.back()).toMatchObject({ stop: undefined, screen: { name: "Tables" } });
    expect(app.calls.filter((call) => !call.startsWith("tap") && call !== "screenshot")).toEqual([]);
    expect(app.calls.filter((call) => call.startsWith("tap"))).toHaveLength(2);
  });

  it("without a person, leaves a skipped sign-in tab only by another tab", async () => {
    const tabs = [
      { label: "Home", opens: "home" },
      { label: "Account", opens: "signIn" },
    ];
    const screens = {
      home: { title: "Tables", controls: [{ label: "Help" }], tabs },
      signIn: { title: "Sign in", controls: FIELDS, tabs },
    };
    const { app, exploration } = await exploring("home", undefined, screens);
    expect((await exploration.tap({ element: "Account" })).screen.name).toBe("Sign in");
    await expect(exploration.back()).rejects.toThrow(/tap another tab/);
    await expect(exploration.tap({ element: "Continue" })).rejects.toThrow(/left to the person/);
    await expect(exploration.tap({ x: 200, y: 220 })).rejects.toThrow(/left to the person/);
    expect(await exploration.tap({ element: "Home" })).toMatchObject({
      stop: undefined,
      screen: { name: "Tables" },
    });
    expect(app.calls.filter((call) => call !== "screenshot")).toEqual(["tap 300,770", "tap 100,770"]);
  });

  it("without a person, stops once going back from a skipped screen with no way out has failed three times", async () => {
    const signIn = { title: "Sign in", controls: [...FIELDS, { label: "Close account", opens: "home" }] };
    const app = fakeApp({ ...SCREENS, home: HOME, signIn }, "home");
    const swipes: string[] = [];
    const exploration = new Exploration({
      // A full-screen sign-in that can't be dragged away.
      app: { ...app, swipe: async () => void swipes.push("swipe") },
      appName: "Tables",
      mapFolder: await tempFolder(),
      budget: { maxActions: 50, maxActionsWithoutNewScreen: 10 },
      settle: NO_WAIT,
    });
    await exploration.tap({ element: "Account" });
    expect((await exploration.back()).stop).toBeUndefined();
    expect((await exploration.back()).stop).toBeUndefined();
    expect((await exploration.back()).stop).toEqual({ kind: "sign-in" });
    expect((await exploration.back()).stop).toEqual({ kind: "sign-in" });
    expect(app.calls.filter((call) => call !== "screenshot")).toEqual(["tap 200,120"]);
    expect(swipes).toHaveLength(3);
  });

  it("stops when the wait for the person ends, as at Ctrl+C", async () => {
    const signingIn = scriptedPerson(["stop"]);
    const { exploration } = await exploring("signIn", signingIn.person);
    const looked = exploration.look();
    await signingIn.answer();
    expect((await looked).stop).toEqual({ kind: "interrupted" });
  });

  it("passes the agent's question to the person, and says so when there is no one to ask", async () => {
    const asking = scriptedPerson([]);
    const { exploration } = await exploring("home", asking.person);
    expect(await exploration.ask("Which plan should I pick?")).toBe("Use the guest plan.");
    expect(asking.asked).toEqual(["Which plan should I pick?"]);
    const alone = await exploring("home");
    await expect(alone.exploration.ask("Which plan?")).rejects.toThrow("No one is at a terminal to answer.");
  });
});
