import {
  type ConstellationMap,
  type ControllerName,
  FIRST_CURRENT_IDS_VERSION,
  type Link,
  type LinkKind,
  MAP_VERSION,
  type Screen,
  type ScreenState,
  screenLabel,
  type Tappable,
} from "@codual/constellation-core";
import {
  centerOf,
  checkTyping,
  elementName,
  findElement,
  hasPasswordField,
  type Point,
  type RunningApp,
  type ScreenElement,
  type TypingRefusal,
} from "@codual/runner";
import { backButton, dismissButton, hasTabBar, isTabButton, screenSize, sheetGrabber } from "./elements.js";
import { ignoringNumbers, namesFromLinks, screenFingerprint, screenName, UNTITLED } from "./fingerprint.js";
import { type Frontier, nearestFrontier, nothingUntried } from "./frontier.js";
import { captureImage } from "./images.js";
import { LAUNCH_SCREEN, LAUNCH_TRIGGER } from "./launch-names.js";
import { isOverlay, overlayKey } from "./overlay.js";
import { type SettleTiming, settledScreen } from "./settled-screen.js";
import {
  everyTappable,
  markTriedOnOverlay,
  needsState,
  overlayTappables,
  readContent,
  stateKind,
  withOverlayTappables,
  withState,
} from "./states.js";
import { type Budget, budgetStop, type StopReason } from "./stops.js";
import {
  controlAround,
  isRisky,
  isTextField,
  markTried,
  tappableAt,
  tappableKey,
  untried,
  withNewTappables,
} from "./tappables.js";
import type { User } from "./user.js";

/** The parts of the running app that exploring uses. */
export type ExploredApp = Pick<
  RunningApp,
  "launchScreenshot" | "describeScreen" | "screenshot" | "tap" | "swipe" | "typeText"
>;

export type TapTarget = { element: string } | Point;

/** Whether a sighting is of a screen first seen now, one seen before, or a menu (an overlay) open over `screen`. */
export type View = "new" | "seen before" | "overlay";

/** What is on screen after a look or an action. */
export interface Sighting {
  screen: Screen;
  view: View;
  elements: ScreenElement[];
  /** What can be tried in view: the overlay's elements, or else the screen's. */
  tappables: Tappable[];
  /** When nothing in view is untried: the nearest known screen that has something, with its name. */
  elsewhere: (Frontier & { name: string }) | undefined;
  /** Set once exploring has stopped, by this step or earlier. */
  stop: StopReason | undefined;
}

export interface UntriedLeft {
  elements: number;
  screens: number;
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
  /** Who signs in and answers the agent's questions; without one, a screen with a password field is skipped. */
  user?: User | undefined;
  /** Asks the running app which view controller shows the screen; undefined when it can't say. */
  askController?: (() => Promise<ControllerName | undefined>) | undefined;
}

interface Step {
  trigger: string;
  kind: LinkKind;
  /** The tappable this step tries, if it presses one. */
  tappable: string | undefined;
  perform(): Promise<void>;
}

// Where a sheet without a handle is dragged down to dismiss it, as shares of the screen's height.
const DISMISS_FROM = 0.6;
const DISMISS_TO = 0.95;
const TYPING_REFUSALS: Record<TypingRefusal, string> = {
  "field-hop":
    "Type one field at a time: nothing may follow a return or tab, since it could go into another field.",
  "password-field": "This screen has a password field, and Constellation never types on it.",
};
const SIGN_IN_REFUSAL =
  "This sign-in screen is left to the user: only a tab in its tab bar can be tapped. Go back, or tap another tab, to explore elsewhere.";
const SIGN_IN_TAB_REFUSAL = "Nothing goes back from this sign-in screen: tap another tab to leave it.";
/** Without a user, how many steps in a row may start and end on a skipped sign-in screen: then there is no way back. */
const MAX_STEPS_STUCK_AT_SIGN_IN = 3;
/** The link from a sign-in screen to the screen the user reached by signing in. */
const SIGNED_IN: Pick<Step, "trigger" | "kind"> = { trigger: "Sign in yourself", kind: "other" };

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
  /** Screens seen with list items, whose looks without any are their empty state. */
  private readonly screensWithItems = new Set<string>();
  /** Sign-in screens left to the user, signed in or skipped: nothing on them is tried or asked about again. */
  private readonly leftToUser = new Set<string>();
  /** Screens whose view controller this run has learned from the app. */
  private readonly controllersAsked = new Set<string>();
  private hasSkippedSignInUnasked = false;
  private stepsStuckAtSignIn = 0;
  /** Aborted once exploring stops, so a question left waiting for the user ends too. */
  private readonly stopping = new AbortController();

  constructor(private readonly options: ExplorationOptions) {
    this.stopped = new Promise((resolve) => {
      this.announceStop = resolve;
    });
    // A version 1 map's screen ids came from an older fingerprint, so none would match; start afresh.
    const previous =
      (options.previous?.version ?? 0) >= FIRST_CURRENT_IDS_VERSION ? options.previous : undefined;
    this.screens = new Map(previous?.screens.map((screen) => [screen.id, screen]));
    this.links = new Map(previous?.links.map((link) => [linkKey(link.from, link.to, link.trigger), link]));
  }

  /** What is on screen now. */
  look(): Promise<Sighting> {
    return this.inTurn(() => this.observe());
  }

  /** The first look, with `atFirstScreen` run on the first screen before getting past a password field. */
  firstLook(atFirstScreen: () => Promise<void>): Promise<Sighting> {
    return this.inTurn(async () => {
      const first = await this.record();
      await atFirstScreen();
      const passed = await this.passSignIn(first);
      // Nothing on a skipped sign-in screen is tapped, so one the app opens on leaves nothing to explore.
      if (this.hasSkippedSignInUnasked) this.finish({ kind: "sign-in" });
      return { ...passed, stop: this.stop };
    });
  }

  /** Taps an element or a point; refuses a risky element, however it is reached. */
  tap(target: TapTarget): Promise<Sighting> {
    return this.act(({ screen, elements }) => {
      const { point, control } = tapOn(elements, target);
      const leavesByTab = control !== undefined && isTabButton(elements, control);
      if (this.leftToUser.has(screen.id) && !leavesByTab) throw new Error(SIGN_IN_REFUSAL);
      return this.tapStep(elements, point, control, "other");
    });
  }

  /**
   * Taps the navigation bar's back button, or else drags a sheet down by its handle (or its middle). A sign-in screen
   * left to the user may have neither, so its own Cancel, Close, Done or Not now button is tapped before dragging.
   */
  back(): Promise<Sighting> {
    return this.act(({ screen, elements }) => {
      const dismiss = this.leftToUser.has(screen.id) ? dismissButton(elements) : undefined;
      const button = backButton(elements) ?? dismiss;
      if (button !== undefined) return this.tapStep(elements, centerOf(button), button, "back");
      const { width, height } = screenSize(elements);
      const grabber = sheetGrabber(elements);
      // A tab has nothing to go back to, and dragging it down would only count as a failed way out.
      if (
        dismiss === undefined &&
        this.leftToUser.has(screen.id) &&
        grabber === undefined &&
        hasTabBar(elements)
      )
        throw new Error(SIGN_IN_TAB_REFUSAL);
      const from = grabber === undefined ? { x: width / 2, y: height * DISMISS_FROM } : centerOf(grabber);
      const to = { x: from.x, y: height * DISMISS_TO };
      const perform = () => this.options.app.swipe(from, to);
      return { trigger: "Swipe down", kind: "back", tappable: undefined, perform };
    });
  }

  /** Types into the focused field; never on a screen with a password field, nor past a return or tab. */
  type(text: string): Promise<Sighting> {
    // The text alone decides this one, so it is refused before taking a turn, even once exploring has stopped.
    if (checkTyping(text, []) === "field-hop") return Promise.reject(new Error(TYPING_REFUSALS["field-hop"]));
    return this.act(() => ({
      trigger: ignoringNumbers(`Type ${JSON.stringify(text)}`),
      kind: "other",
      tappable: this.focusedField,
      perform: async () => {
        // Read live: the app may have moved to a sign-in screen since the last look.
        const refusal = checkTyping(text, await this.options.app.describeScreen());
        if (refusal !== undefined) throw new Error(TYPING_REFUSALS[refusal]);
        await this.options.app.typeText(text);
      },
    }));
  }

  /** Asks the user one question from the agent, in turn with every step. */
  ask(question: string): Promise<string> {
    return this.inTurn(() => {
      if (this.options.user === undefined) throw new Error("No one is at a terminal to answer.");
      return this.options.user.ask(question, this.stopping.signal);
    });
  }

  /** Ends exploring; the first reason given is the one that stands. */
  finish(stop: StopReason): void {
    if (this.stop !== undefined) return;
    this.stop = stop;
    this.announceStop(stop);
    this.stopping.abort();
  }

  get actions(): number {
    return this.progress.actions;
  }

  /** Whether a sign-in screen was skipped because no one was there to ask. */
  get skippedSignInUnasked(): boolean {
    return this.hasSkippedSignInUnasked;
  }

  /** How many elements are still untried, over how many screens. */
  get untriedLeft(): UntriedLeft {
    const counts = [...this.tappablesByScreen().values()].map((tappables) => untried(tappables).length);
    return {
      elements: counts.reduce((sum, count) => sum + count, 0),
      screens: counts.filter((count) => count > 0).length,
    };
  }

  /**
   * Records the app's launch screen, shown before the screen in view now, with the link the app follows from it by
   * itself. It replaces a launch screen an earlier run recorded. Called before any step.
   */
  recordLaunch(image: string): void {
    const first = this.current?.screen;
    if (first === undefined) throw new Error("The launch screen is recorded after the first look.");
    this.forgetLaunch();
    const state: ScreenState = { kind: "default", key: "", image, seenAt: this.now() };
    this.screens.set(LAUNCH_SCREEN.id, { ...LAUNCH_SCREEN, states: [state], tappables: [] });
    const link: Link = {
      from: LAUNCH_SCREEN.id,
      to: first.id,
      trigger: LAUNCH_TRIGGER,
      kind: "auto",
      confirmed: true,
    };
    this.links.set(linkKey(link.from, link.to, link.trigger), link);
  }

  /** Drops a launch screen an earlier run recorded, and its link, once a run sees the app open without one. */
  forgetLaunch(): void {
    this.screens.delete(LAUNCH_SCREEN.id);
    for (const [key, link] of this.links) if (link.from === LAUNCH_SCREEN.id) this.links.delete(key);
  }

  map(): ConstellationMap {
    const links = [...this.links.values()];
    const linkNames = namesFromLinks(links);
    return {
      version: MAP_VERSION,
      app: { name: this.options.appName, platform: "ios" },
      screens: [...this.screens.values()].map((screen) =>
        screen.name === UNTITLED ? { ...screen, name: linkNames.get(screen.id) ?? UNTITLED } : screen,
      ),
      links,
    };
  }

  /**
   * Names the screen in view by what it is for, as the agent sees it. Kept across runs; naming it again replaces it.
   * Not an action, since nothing on screen changes, but taken in turn, so a step still recording can't undo it.
   */
  namePurpose(purpose: string): Promise<Sighting> {
    return this.inTurn(async () => {
      const current = this.current;
      if (current === undefined) throw new Error("Look at the screen first.");
      const screen = { ...(this.screens.get(current.screen.id) ?? current.screen), purpose };
      this.screens.set(screen.id, screen);
      this.current = { ...current, screen };
      return { ...this.current, stop: this.stop };
    });
  }

  private act(plan: (before: Sighting) => Step): Promise<Sighting> {
    return this.inTurn(async () => {
      const before = this.current ?? (await this.observe());
      if (this.stop !== undefined) return { ...before, stop: this.stop };
      const step = plan(before);
      await step.perform();
      this.progress.actions += 1;
      if (step.tappable !== undefined) this.markTried(before, step.tappable);
      const after = await this.passSignIn(await this.recordFrom(before, step));
      this.progress.actionsWithoutNewScreen =
        after.view === "new" ? 0 : this.progress.actionsWithoutNewScreen + 1;
      const isStuck = this.isSkippedUnasked(before) && this.isSkippedUnasked(after);
      this.stepsStuckAtSignIn = isStuck ? this.stepsStuckAtSignIn + 1 : 0;
      if (this.stepsStuckAtSignIn >= MAX_STEPS_STUCK_AT_SIGN_IN) this.finish({ kind: "sign-in" });
      const overBudget = budgetStop(this.progress, this.options.budget);
      if (overBudget !== undefined) this.finish(overBudget);
      // Checked only after an action, so a first screen with nothing to tap yet (a splash) doesn't end the run.
      if (nothingUntried(this.tappablesByScreen())) this.finish({ kind: "all-tried" });
      return { ...after, stop: this.stop };
    });
  }

  /** Records what is on screen, getting past a password field first. */
  private async observe(): Promise<Sighting> {
    return this.passSignIn(await this.record());
  }

  /** At a password field, waits for the user to sign in; elsewhere, the sighting as it is. */
  private async passSignIn(sighting: Sighting): Promise<Sighting> {
    const waits = this.stop === undefined && !this.leftToUser.has(sighting.screen.id);
    return waits && hasPasswordField(sighting.elements) ? this.waitForSignIn(sighting) : sighting;
  }

  /**
   * Hands the app to the user, who signs in on the simulator. Nothing on screen is read or captured until they
   * answer: then exploring carries on from the screen they reached, skips this one, or stops. With no one to ask,
   * the screen is skipped.
   */
  private async waitForSignIn(atSignIn: Sighting): Promise<Sighting> {
    const { user } = this.options;
    if (user === undefined) this.hasSkippedSignInUnasked = true;
    const answer = user === undefined ? "skip" : await user.signIn(this.stopping.signal);
    if (answer === "signed-in") return this.afterSignIn(atSignIn);
    if (answer === "skip") this.leftToUser.add(atSignIn.screen.id);
    else this.finish({ kind: "interrupted" });
    this.current = this.sighting(atSignIn.screen, { ...atSignIn, tappables: this.inView(atSignIn) });
    return this.current;
  }

  /** Carries on from the screen the user reached; one still asking for a password is asked about again. */
  private async afterSignIn(atSignIn: Sighting): Promise<Sighting> {
    const arrived = await this.recordFrom(atSignIn, SIGNED_IN);
    if (arrived.screen.id !== atSignIn.screen.id) this.leftToUser.add(atSignIn.screen.id);
    return this.passSignIn(arrived);
  }

  /** Records the screen a step led to, and the link to it when it is another screen. */
  private async recordFrom(before: Sighting, step: Pick<Step, "trigger" | "kind">): Promise<Sighting> {
    const arrived = await this.record();
    if (arrived.screen.id !== before.screen.id) this.recordLink(before.screen.id, arrived.screen.id, step);
    return arrived;
  }

  /**
   * Records what is on screen: its state (screenshotted once) and what can be tried on it. An overlay's elements stay
   * with the overlay's state, apart from the screen beneath.
   */
  private async record(): Promise<Sighting> {
    const elements = await settledScreen(() => this.options.app.describeScreen(), this.options.settle);
    const { id, view, state } = this.place(elements);
    const known = this.screens.get(id) ?? { id, name: UNTITLED, states: [], tappables: [] };
    // Named afresh from what it shows each time, so a better rule renames screens an earlier run named.
    const screen =
      view === "overlay"
        ? known
        : await this.withController({ ...known, name: screenName(elements) ?? UNTITLED });
    const added = needsState(screen.states, state)
      ? withState(screen.states, {
          ...state,
          image: await captureImage(this.options.app, this.options.mapFolder),
          seenAt: this.now(),
        })
      : screen.states;
    const recorded =
      view === "overlay"
        ? { ...screen, states: withOverlayTappables(added, state.key, elements) }
        : { ...screen, states: added, tappables: withNewTappables(screen.tappables, elements) };
    this.screens.set(id, recorded);
    const tappables = view === "overlay" ? overlayTappables(recorded.states, state.key) : recorded.tappables;
    this.current = this.sighting(recorded, {
      view,
      elements,
      tappables: this.inView({ screen: recorded, tappables }),
    });
    return this.current;
  }

  /** The screen with its view controller, asked of the app once a run, so a changed one replaces an earlier run's. */
  private async withController(screen: Screen): Promise<Screen> {
    if (this.options.askController === undefined || this.controllersAsked.has(screen.id)) return screen;
    const controller = await this.options.askController();
    if (controller === undefined) return screen;
    this.controllersAsked.add(screen.id);
    return { ...screen, controller };
  }

  private isSkippedUnasked({ screen }: Sighting): boolean {
    return this.options.user === undefined && this.leftToUser.has(screen.id);
  }

  /** What can be tried in view: nothing on a screen left to the user. */
  private inView({ screen, tappables }: Pick<Sighting, "screen" | "tappables">): Tappable[] {
    return this.leftToUser.has(screen.id) ? [] : tappables;
  }

  /** Where the sighting belongs: a menu over the screen before it is that screen's overlay; else its own screen. */
  private place(elements: readonly ScreenElement[]): {
    id: string;
    view: View;
    state: Pick<ScreenState, "kind" | "key">;
  } {
    const under = this.current?.screen;
    if (under !== undefined && isOverlay(elements)) {
      return { id: under.id, view: "overlay", state: { kind: "overlay", key: overlayKey(elements) } };
    }
    const id = screenFingerprint(elements);
    const content = readContent(elements);
    const kind = stateKind(content, {
      isFirstState: !this.screens.has(id),
      hasShownItems: this.screensWithItems.has(id),
    });
    if (content.hasItems) this.screensWithItems.add(id);
    return { id, view: this.screens.has(id) ? "seen before" : "new", state: { kind, key: content.key } };
  }

  private sighting(screen: Screen, inView: Pick<Sighting, "view" | "elements" | "tappables">): Sighting {
    const frontier =
      untried(inView.tappables).length > 0
        ? undefined
        : nearestFrontier(screen.id, this.tappablesByScreen(), [...this.links.values()]);
    const elsewhere =
      frontier === undefined ? undefined : { ...frontier, name: labelOf(this.screens.get(frontier.screen)) };
    return { screen, ...inView, elsewhere, stop: this.stop };
  }

  private now(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }

  /** Marks `key` tried where it was in view: on the overlay that was open, else on the screen. */
  private markTried({ screen: { id }, view, elements }: Sighting, key: string): void {
    const screen = this.screens.get(id);
    if (screen === undefined) return;
    this.screens.set(
      id,
      view === "overlay"
        ? { ...screen, states: markTriedOnOverlay(screen.states, overlayKey(elements), key) }
        : { ...screen, tappables: markTried(screen.tappables, key) },
    );
  }

  /** Everything that can be tried on each screen, its overlays' elements included; screens left to the user aren't. */
  private tappablesByScreen() {
    const screens = [...this.screens.values()].filter((screen) => !this.leftToUser.has(screen.id));
    return new Map(screens.map((screen) => [screen.id, everyTappable(screen)]));
  }

  private tapStep(
    elements: readonly ScreenElement[],
    target: Point,
    element: ScreenElement | undefined,
    kind: LinkKind,
  ): Step {
    if (element !== undefined && isRisky(element)) {
      throw new Error(
        `"${elementName(element)}" looks risky (it could delete, pay or send something), so it is skipped.`,
      );
    }
    const point = { x: Math.round(target.x), y: Math.round(target.y) };
    const key = element === undefined ? undefined : tappableKey(elements, element);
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

  private recordLink(from: string, to: string, { trigger, kind }: Pick<Step, "trigger" | "kind">): void {
    const key = linkKey(from, to, trigger);
    if (!this.links.has(key)) this.links.set(key, { from, to, trigger, kind, confirmed: true });
  }

  private inTurn<T>(step: () => Promise<T>): Promise<T> {
    const result = this.queue.then(step);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

/** Where a tap on `target` lands, and the control it presses there, if any. */
function tapOn(
  elements: readonly ScreenElement[],
  target: TapTarget,
): { point: Point; control: ScreenElement | undefined } {
  if (!("element" in target)) return { point: target, control: tappableAt(elements, target) };
  const element = findElement(elements, target.element);
  return { point: centerOf(element), control: controlAround(elements, element) };
}

const linkKey = (from: string, to: string, trigger: string) => JSON.stringify([from, to, trigger]);

const labelOf = (screen: Screen | undefined) => (screen === undefined ? "" : screenLabel(screen));
