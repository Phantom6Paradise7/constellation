import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ScreenElement } from "@codual/runner";
import sharp from "sharp";
import { afterEach } from "vitest";
import type { ExploredApp } from "../../src/exploration.js";

/** One control on a fake screen, and the screen tapping it opens. */
export interface FakeControl {
  label: string;
  role?: string;
  opens?: string;
}

/**
 * A fake screen: a title and a column of controls; `backButton` adds a navigation bar with a Back button, `barButton`
 * one with a trailing button, and `tabs` a tab bar.
 */
export interface FakeScreen {
  title: string;
  controls: readonly FakeControl[];
  backButton?: boolean;
  barButton?: FakeControl;
  tabs?: readonly FakeControl[];
}

const WIDTH = 400;
const HEIGHT = 800;
const ROW_HEIGHT = 50;
const FIRST_ROW_Y = 100;
const TAB_BAR_HEIGHT = 60;
const TAB_BAR_Y = HEIGHT - TAB_BAR_HEIGHT;
const TRAILING_X = (WIDTH * 2) / 3;

export interface FakeApp extends ExploredApp {
  /** Every call the app got, such as "tap 200,125", "swipe" or "screenshot". */
  calls: string[];
  /** The screen it shows now. */
  showing(): string;
  /** Opens `name` as a person would on the simulator, outside Constellation. */
  show(name: string): void;
}

/**
 * An app that shows `screens`, starting at `start`; Back and a swipe go to the screen before. `launch` is the picture
 * taken as it launched.
 */
export function fakeApp(
  screens: Readonly<Record<string, FakeScreen>>,
  start: string,
  launch?: Uint8Array,
): FakeApp {
  const history = [start];
  const calls: string[] = [];
  const showing = () => history.at(-1) ?? start;
  const screen = () => {
    const shown = screens[showing()];
    if (shown === undefined) throw new Error(`No fake screen ${showing()}.`);
    return shown;
  };
  return {
    calls,
    showing,
    show: (name) => history.push(name),
    launchScreenshot: launch,
    describeScreen: async () => elementsOf(screen()),
    screenshot: async (file) => {
      calls.push("screenshot");
      await writeFile(file, await pictureOf(showing()));
    },
    tap: async (x, y) => {
      calls.push(`tap ${x},${y}`);
      if (screen().backButton === true && y < FIRST_ROW_Y && x < WIDTH / 3) history.pop();
      const control = controlAt(screen(), x, y);
      if (control?.opens !== undefined) history.push(control.opens);
    },
    swipe: async () => {
      calls.push("swipe");
      if (history.length > 1) history.pop();
    },
    typeText: async (text) => {
      calls.push(`type ${text}`);
    },
  };
}

/** The control a tap at the point presses: the bar's trailing button, a tab, or a row. */
function controlAt({ controls, barButton, tabs = [] }: FakeScreen, x: number, y: number) {
  if (y < FIRST_ROW_Y) return x > TRAILING_X ? barButton : undefined;
  if (y >= TAB_BAR_Y) return tabs[Math.floor(x / (WIDTH / tabs.length))];
  return controls[Math.floor((y - FIRST_ROW_Y) / ROW_HEIGHT)];
}

const button = (label: string, frame: ScreenElement["frame"]): ScreenElement => ({
  role: "button",
  label,
  frame,
  children: [],
});

function elementsOf({ title, controls, backButton, barButton, tabs = [] }: FakeScreen): ScreenElement[] {
  const barButtons = [
    ...(backButton === true ? [button("Back", [8, 50, 60, 30])] : []),
    ...(barButton === undefined ? [] : [button(barButton.label, [TRAILING_X + 8, 50, 60, 30])]),
  ];
  const bar: ScreenElement[] =
    barButtons.length > 0
      ? [{ role: "navigationBar", label: title, frame: [0, 40, WIDTH, 50], children: barButtons }]
      : [{ role: "text", label: title, frame: [20, 50, 200, 40], children: [] }];
  const tabWidth = WIDTH / Math.max(tabs.length, 1);
  const tabBar: ScreenElement[] =
    tabs.length === 0
      ? []
      : [
          {
            role: "tabBar",
            label: "Tab Bar",
            frame: [0, TAB_BAR_Y, WIDTH, TAB_BAR_HEIGHT],
            children: tabs.map(({ label }, index) =>
              button(label, [index * tabWidth, TAB_BAR_Y, tabWidth, TAB_BAR_HEIGHT]),
            ),
          },
        ];
  const rows = controls.map(
    ({ label, role }, index): ScreenElement => ({
      role: role ?? "button",
      label,
      frame: [20, FIRST_ROW_Y + index * ROW_HEIGHT, 360, ROW_HEIGHT - 10],
      children: [],
    }),
  );
  return [
    {
      role: "application",
      label: "Fake",
      frame: [0, 0, WIDTH, HEIGHT],
      children: [...bar, ...rows, ...tabBar],
    },
  ];
}

/**
 * A tiny PNG whose colour is set by the screen's name, so each screen's picture differs and repeats exactly, with a
 * white bar across the top like a status bar, so it isn't blank.
 */
export async function pictureOf(name: string): Promise<Buffer> {
  const [red = 0, green = 0, blue = 0] = createHash("sha256").update(name).digest();
  const bar = await sharp({ create: { width: 8, height: 3, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer();
  return sharp({ create: { width: 8, height: 16, channels: 3, background: { r: red, g: green, b: blue } } })
    .composite([{ input: bar, left: 0, top: 0 }])
    .png()
    .toBuffer();
}

/** A launch screen's picture: a mark in the middle of a plain background. */
export async function splashPicture(): Promise<Buffer> {
  const mark = await sharp({ create: { width: 4, height: 6, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer();
  return sharp({ create: { width: 8, height: 16, channels: 3, background: "#202020" } })
    .composite([{ input: mark, left: 2, top: 5 }])
    .png()
    .toBuffer();
}

/** A picture of one flat colour, as taken before the app has drawn anything. */
export const blankPicture = () =>
  sharp({ create: { width: 8, height: 16, channels: 3, background: "#000000" } })
    .png()
    .toBuffer();

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

/** A new empty folder, removed after the test. */
export async function tempFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "constellation-explore-test-"));
  folders.push(folder);
  return folder;
}

export const NO_WAIT = { intervalMs: 0, limitMs: 0 };
export const AT_TEN = () => new Date("2026-11-29T10:00:00.000Z");

/** A small app: a home screen, a sheet to join a table, and settings with a risky button. */
export const TABLES: Readonly<Record<string, FakeScreen>> = {
  home: {
    title: "Tables",
    controls: [
      { label: "Join a table", opens: "join" },
      { label: "Settings", opens: "settings" },
    ],
  },
  join: { title: "Join a table", controls: [{ label: "Code", role: "textField" }] },
  settings: {
    title: "Settings",
    backButton: true,
    controls: [{ label: "Delete account" }, { label: "About", opens: "about" }],
  },
  about: { title: "About", backButton: true, controls: [] },
  signIn: { title: "Sign in", controls: [{ label: "Password", role: "secureTextField" }] },
};
