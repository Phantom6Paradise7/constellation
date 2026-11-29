import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import type { ScreenElement } from "@codual/constellation-runner";
import { z } from "zod";
import { appContent } from "../../src/elements.js";
import type { ExploredApp } from "../../src/exploration.js";
import { pictureOf } from "./fake-app.js";

const elementSchema: z.ZodType<ScreenElement> = z.lazy(() =>
  z.object({
    role: z.string(),
    label: z.string().exactOptional(),
    id: z.string().exactOptional(),
    value: z.string().exactOptional(),
    frame: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    children: z.array(elementSchema),
  }),
);

/** Screens read from a real card game on the simulator, as the runner described them. */
export type RecordedScreen =
  | "create-table"
  | "game-dealing"
  | "game-draw"
  | "join"
  | "join-autofill"
  | "menu"
  | "settings"
  | "table-open"
  | "tables-empty"
  | "tables-one-group"
  | "tables-two-groups";

function recordedRaw(name: RecordedScreen): ScreenElement[] {
  const text = readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), "utf8");
  return z.array(elementSchema).parse(JSON.parse(text));
}

/** A recorded screen as exploring sees it: the app's own elements, without the keyboard. */
export const recorded = (name: RecordedScreen) => appContent(recordedRaw(name));

/** An app that shows whichever recorded screen the test sets; screenshots differ by screen. */
export function recordedApp(start: RecordedScreen): ExploredApp & { show(name: RecordedScreen): void } {
  let showing = start;
  return {
    show: (name) => {
      showing = name;
    },
    launchScreenshot: undefined,
    describeScreen: async () => recordedRaw(showing),
    screenshot: async (file) => writeFile(file, await pictureOf(showing)),
    tap: async () => undefined,
    swipe: async () => undefined,
    typeText: async () => undefined,
  };
}
