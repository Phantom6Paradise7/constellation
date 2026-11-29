import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { ConstellationMap, Link, LinkKind, Screen } from "@codual/constellation-core";
import {
  centerOf,
  elementName,
  findElement,
  type Point,
  type RunningApp,
  type ScreenElement,
} from "@codual/constellation-runner";
import { appContent, asksToSignIn, backButton, screenSize, sheetGrabber } from "./elements.js";
import { ignoringNumbers, screenFingerprint, screenName } from "./fingerprint.js";
import { type Frontier, nearestFrontier, nothingUntried } from "./frontier.js";
import { storeImage } from "./images.js";
import {
  controlAround,
  elementKey,
  isRisky,
  isTextField,
  markTried,
  tappableAt,
  untried,
  withNewTappables,
} from "./tappables.js";

/** How many actions one run may take; its time limit is kept by whoever starts it. */
export interface Budget {
  maxActions: number;
  /** Stops after this many actions in a row found no new screen. */
  maxActionsWithoutNewScreen: number;
}

/** Why an exploration ended. */
export type StopReason =
  | { kind: "done"; reason: string }
  | { kind: "all-tried" }
  | { kind: "time-up" }
  | { kind: "actions-spent" }
  | { kind: "nothing-new" }
  | { kind: "sign-in" }
  | { kind: "agent-exited" }
  | { kind: "interrupted" };

/** Each way exploring stops: what to tell the agent and the user, and why elements were left untried. */
const STOPS: Readonly<Record<StopReason["kind"], { sentence: string; leftUntried: string }>> = {
  done: { sentence: "The agent finished:", leftUntried: "the agent finished first" },
  "all-tried": {
    sentence: "Every element on every screen found has been tried or skipped.",
    leftUntried: "",
  },
  "time-up": { sentence: "The time limit was reached.", leftUntried: "ran out of time" },
  "actions-spent": { sentence: "The limit on actions was reached.", leftUntried: "ran out of actions" },
  "nothing-new": {
    sentence: "Recent actions found no new screens.",
    leftUntried: "nothing new was turning up",
  },
  "sign-in": { sentence: "The app asks to sign in.", leftUntried: "stopped at sign-in" },
  "agent-exited": { sentence: "The agent stopped.", leftUntried: "the agent stopped" },
  interrupted: { sentence: "You stopped it.", leftUntried: "you stopped it" },
};

export const describeStop = (stop: StopReason) =>
  stop.kind === "done" ? `${STOPS.done.sentence} ${stop.reason}` : STOPS[stop.kind].sentence;

export const untriedBecause = (stop: StopReason) => STOPS[stop.kind].leftUntried;

/** The budget rule the progress has run into, if any. */
export function budgetStop(
  progress: { actions: number; actionsWithoutNewScreen: number },
  budget: Budget,
): StopReason | undefined {
  if (progress.actions >= budget.maxActions) return { kind: "actions-spent" };
  if (progress.actionsWithoutNewScreen >= budget.maxActionsWithoutNewScreen) return { kind: "nothing-new" };
  return undefined;
}

/** The parts of the running app that exploring uses. */
export type ExploredApp = Pick<RunningApp, "describeScreen" | "screenshot" | "tap" | "swipe" | "typeText">;

export type TapTarget = { element: string } | Point;

/** What is on screen after a look or an action. */
export interface Sighting {
  screen: Screen;
  isNew: boolean;
  elements: ScreenElement[];
  /** When nothing here is untried: the nearest known screen that has something, with its name. */
  elsewhere: (Frontier & { name: string }) | undefined;
  /** Set once exploring has stopped, by this step or earlier. */
  stop: StopReason | undefined;
}

export interface SettleTiming {
  intervalMs: number;
  limitMs: number;
}

export interface ExplorationOptions {
  app: ExploredApp;
  appName: string;
  /** Where the map's images go. */
  mapFolder: string;
  budget: Budget;
  /** An earlier run's map, to carry on where it left off. */
  previous?: ConstellationMap | undefined;
  now?: () => Date;
  settle?: SettleTiming;
}

interface Step {
  trigger: string;
  kind: LinkKind;
  /** The tappable this step tries, if it presses one. */
  tappable: string | undefined;
  perform(): Promise<void>;
}

const SETTLE: SettleTiming = { intervalMs: 300, limitMs: 5_000 };
// Where a sheet without a handle is dragged down to dismiss it, as shares of the screen's height.
const DISMISS_FROM = 0.6;
const DISMISS_TO = 0.95;

/**
 * One run's record of the app: every screen seen, what has been tried on each, and every action that led from one
 * screen to another. Steps run one at a time, and none runs once exploring has stopped.
 */
export class Exploration {
  readonly stopped: Promise<StopReason>;
  private readonly screens: Map<string, Screen>;
  private readonly links: Map<string, Link>;
  private current: Sighting | undefined;
  private progress = { actions: 0, actionsWithoutNewScreen: 0 };
  private stop: StopReason | undefined;
  private announceStop: (stop: StopReason) => void = () => undefined;
  private queue: Promise<unknown> = Promise.resolve();
  /** The text field the last tap focused, which typing tries. */
  private focusedField: string | undefined;

  constructor(private readonly options: ExplorationOptions) {
    this.stopped = new Promise((resolve) => {
      this.announceStop = resolve;
    });
    const previous = options.previous;
    this.screens = new Map(previous?.screens.map((screen) => [screen.id, screen]));
    this.links = new Map(previous?.links.map((link) => [linkKey(link.from, link.to, link.trigger), link]));
  }

  /** What is on screen now. */
  look(): Promise<Sighting> {
    return this.inTurn(() => this.observe());
  }

  /** Taps an element or a point; refuses a risky element, however it is reached. */
  tap(target: TapTarget): Promise<Sighting> {
    return this.act(({ elements }) => {
      if (!("element" in target)) return this.tapStep(target, tappableAt(elements, target), "other");
      const element = findElement(elements, target.element);
      return this.tapStep(centerOf(element), controlAround(elements, element), "other");
    });
  }

  /** Taps the navigation bar's back button, or else drags a sheet down by its handle (or its middle). */
  back(): Promise<Sighting> {
    return this.act(({ elements }) => {
      const button = backButton(elements);
      if (button !== undefined) return this.tapStep(centerOf(button), button, "back");
      const { width, height } = screenSize(elements);
      const grabber = sheetGrabber(elements);
      const from = grabber === undefined ? { x: width / 2, y: height * DISMISS_FROM } : centerOf(grabber);
      const to = { x: from.x, y: height * DISMISS_TO };
      const perform = () => this.options.app.swipe(from, to);
      return { trigger: "Swipe down", kind: "back", tappable: undefined, perform };
    });
  }

  type(text: string): Promise<Sighting> {
    return this.act(() => ({
      trigger: ignoringNumbers(`Type ${JSON.stringify(text)}`),
      kind: "other",
      tappable: this.focusedField,
      perform: () => this.options.app.typeText(text),
    }));
  }

  /** Ends exploring; the first reason given is the one that stands. */
  finish(stop: StopReason): void {
    if (this.stop !== undefined) return;
    this.stop = stop;
    this.announceStop(stop);
  }

  get actions(): number {
    return this.progress.actions;
  }

  map(): ConstellationMap {
    return {
      version: 1,
      app: { name: this.options.appName, platform: "ios" },
      screens: [...this.screens.values()],
      links: [...this.links.values()],
    };
  }

  private act(plan: (before: Sighting) => Step): Promise<Sighting> {
    return this.inTurn(async () => {
      const before = this.current ?? (await this.observe());
      if (this.stop !== undefined) return { ...before, stop: this.stop };
      const step = plan(before);
      await step.perform();
      this.progress.actions += 1;
      if (step.tappable !== undefined) this.markTried(before.screen.id, step.tappable);
      const after = await this.observe();
      if (after.screen.id !== before.screen.id) this.recordLink(before.screen.id, after.screen.id, step);
      this.progress.actionsWithoutNewScreen = after.isNew ? 0 : this.progress.actionsWithoutNewScreen + 1;
      const overBudget = budgetStop(this.progress, this.options.budget);
      if (overBudget !== undefined) this.finish(overBudget);
      // Checked only after an action, so a first screen with nothing to tap yet (a splash) doesn't end the run.
      if (nothingUntried(this.tappablesByScreen())) this.finish({ kind: "all-tried" });
      return { ...after, stop: this.stop };
    });
  }

  private async observe(): Promise<Sighting> {
    const elements = await this.settledScreen();
    const id = screenFingerprint(elements);
    const known = this.screens.get(id);
    const screen = known === undefined ? await this.newScreen(id, elements) : known;
    this.screens.set(id, { ...screen, tappables: withNewTappables(screen.tappables, elements) });
    if (asksToSignIn(elements)) this.finish({ kind: "sign-in" });
    this.current = this.sighting(id, elements, known === undefined);
    return this.current;
  }

  private sighting(id: string, elements: ScreenElement[], isNew: boolean): Sighting {
    const screen = this.screens.get(id);
    if (screen === undefined) throw new Error(`Screen ${id} isn't recorded.`);
    const frontier =
      untried(screen.tappables).length > 0
        ? undefined
        : nearestFrontier(id, this.tappablesByScreen(), [...this.links.values()]);
    const elsewhere =
      frontier === undefined
        ? undefined
        : { ...frontier, name: this.screens.get(frontier.screen)?.name ?? "" };
    return { screen, isNew, elements, elsewhere, stop: this.stop };
  }

  private async newScreen(id: string, elements: readonly ScreenElement[]): Promise<Screen> {
    const seenAt = (this.options.now?.() ?? new Date()).toISOString();
    const name = screenName(elements, `Screen ${this.screens.size + 1}`);
    return { id, name, states: [{ kind: "default", image: await this.capture(), seenAt }], tappables: [] };
  }

  private markTried(screenId: string, key: string): void {
    const screen = this.screens.get(screenId);
    if (screen !== undefined)
      this.screens.set(screenId, { ...screen, tappables: markTried(screen.tappables, key) });
  }

  private tappablesByScreen() {
    return new Map([...this.screens.values()].map((screen) => [screen.id, screen.tappables]));
  }

  private tapStep(target: Point, element: ScreenElement | undefined, kind: LinkKind): Step {
    if (element !== undefined && isRisky(element)) {
      throw new Error(
        `"${elementName(element)}" looks risky (it could delete, pay or send something), so it is skipped.`,
      );
    }
    const point = { x: Math.round(target.x), y: Math.round(target.y) };
    const key = element === undefined ? undefined : elementKey(element);
    const isField = element !== undefined && isTextField(element);
    return {
      trigger: ignoringNumbers(
        element === undefined ? `Tap at ${point.x},${point.y}` : `Tap ${elementName(element)}`,
      ),
      kind,
      // A field is tried once something is typed into it, so focusing it can't end exploring before the typing.
      tappable: isField ? undefined : key,
      perform: async () => {
        await this.options.app.tap(point.x, point.y);
        this.focusedField = isField ? key : undefined;
      },
    };
  }

  private recordLink(from: string, to: string, { trigger, kind }: Step): void {
    const key = linkKey(from, to, trigger);
    if (!this.links.has(key)) this.links.set(key, { from, to, trigger, kind, confirmed: true });
  }

  private async capture(): Promise<string> {
    const file = path.join(this.options.mapFolder, `capture-${process.pid}.png`);
    try {
      await this.options.app.screenshot(file);
      return await storeImage(await readFile(file), this.options.mapFolder);
    } finally {
      await rm(file, { force: true });
    }
  }

  /** The screen once two reads in a row are the same screen, or the last read at the limit. */
  private async settledScreen(): Promise<ScreenElement[]> {
    const { intervalMs, limitMs } = this.options.settle ?? SETTLE;
    const giveUpAt = Date.now() + limitMs;
    let previous = appContent(await this.options.app.describeScreen());
    for (;;) {
      await delay(intervalMs);
      const current = appContent(await this.options.app.describeScreen());
      if (screenFingerprint(current) === screenFingerprint(previous) || Date.now() >= giveUpAt)
        return current;
      previous = current;
    }
  }

  private inTurn<T>(step: () => Promise<T>): Promise<T> {
    const result = this.queue.then(step);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

const linkKey = (from: string, to: string, trigger: string) => JSON.stringify([from, to, trigger]);
