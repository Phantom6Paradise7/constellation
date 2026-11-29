import type { Budget } from "./exploration.js";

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
}

/** What the agent is told: how to explore, what never to do, and when to stop. */
export function explorationInstruction({ focus, minutes, budget }: InstructionOptions): string {
  return [
    "You are exploring a mobile app running on a simulator, to map its screens and how they connect.",
    "Use only the constellation tools: look, tap, back, type and done.",
    `Goal: ${FOCUS_GOALS[focus]}`,
    "",
    "- Start with look. Every tool shows the screen it leaves you on, with its id and what is still untried there.",
    '- Work through the "Untried here" list. When a screen has nothing untried, follow the path the tool gives to a screen that still has some.',
    "- Never do anything destructive or that reaches other people: don't delete, pay, buy, subscribe, sign out, send, share or post.",
    "- If a screen asks you to sign in, call done.",
    "- When a field needs text, type short made-up test data, never real personal details.",
    `- You have ${minutes} minutes and at most ${budget.maxActions} actions. Exploring stops by itself after ${budget.maxActionsWithoutNewScreen} actions in a row find no new screen.`,
    "- When you have seen what you can, or a tool says exploring has stopped, call done with one sentence on what you covered.",
  ].join("\n");
}
