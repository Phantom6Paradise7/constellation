import type { Budget } from "./stops.js";
import { BLOCKED } from "./tools.js";

export const FOCUSES = ["everything", "journey", "edges"] as const;
export type Focus = (typeof FOCUSES)[number];

const FOCUS_GOALS: Readonly<Record<Focus, string>> = {
  everything: "Visit as many different screens as you can, across the whole app.",
  journey:
    "Follow the app's main journey, the path a new user takes through its core task, from start to end.",
  edges: "Look for edge cases: empty states, errors, validation messages, cancel paths and unusual input.",
};

export interface InstructionOptions {
  focus: Focus;
  minutes: number;
  budget: Budget;
  /** Screens the app's code has that no run has reached yet, by name, to look for. */
  missing?: readonly string[] | undefined;
}

/** More names than this would crowd the instruction; the rest are left for later runs. */
const MAX_MISSING = 30;

/** What the agent is told: how to explore, what never to do, and when to stop. */
export function explorationInstruction({ focus, minutes, budget, missing = [] }: InstructionOptions): string {
  const lines = [
    "You are exploring a mobile app running on a simulator, to map its screens and how they connect.",
    "Use only the constellation tools: look, tap, back, type, name, ask and done.",
    `Goal: ${FOCUS_GOALS[focus]}`,
    "",
    "- Start with look. Every tool shows the screen it leaves you on, with its id and what is still untried there.",
    '- When a screen says it isn\'t named yet, call name with what it is for, in 1 to 4 words: "Choose languages", "Article", "Checkout", not the text it shows.',
    '- Work through the "Untried here" list. When a screen has nothing untried, follow the path the tool gives to a screen that still has some.',
    "- Never do anything destructive or that reaches other people: don't delete, pay, buy, subscribe, sign out, send, share or post.",
    "- Never type a password. At a password field, Constellation asks the user to sign in on the simulator; carry on from the screen the tool shows next. If that is still the sign-in screen, it was skipped: go back, or tap another tab, and explore the rest of the app.",
    "- When only the user can decide something, call ask with one short question. Never ask for passwords, codes or personal details.",
    "- When a field needs text, type short made-up test data, never real personal details.",
    `- You have ${minutes} minutes and at most ${budget.maxActions} actions. Exploring stops by itself after ${budget.maxActionsWithoutNewScreen} actions in a row find no new screen.`,
    `- Use all the time you have. done is refused while anything is untried and time is left, unless the reason starts "${BLOCKED}" (such as "${BLOCKED} needs sign-in" or "${BLOCKED} only risky elements are left").`,
    "- When nothing is left, or a tool says exploring has stopped, call done with one sentence on what you covered.",
  ];
  if (missing.length > 0) lines.push(missingLine(missing));
  return lines.join("\n");
}

/** The screens earlier runs missed, as one more thing to look for. */
function missingLine(missing: readonly string[]): string {
  const named = missing.slice(0, MAX_MISSING).join(", ");
  const more = missing.length > MAX_MISSING ? `, and ${missing.length - MAX_MISSING} more` : "";
  return `- The app's code has screens no run has reached yet: ${named}${more}. Look for ways to them, such as tabs, menus and settings.`;
}
