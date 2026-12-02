import { createInterface } from "node:readline/promises";
import type { Readable, Writable } from "node:stream";
import type { Person, SignInAnswer } from "@codual/constellation-explore";

export const SIGN_IN_PROMPT =
  "\nSign in on the simulator. When you're fully signed in, press Enter. Press S to skip this screen. ";
const ANSWERS: ReadonlyMap<string, SignInAnswer> = new Map([
  ["", "signed-in"],
  ["s", "skip"],
]);

/** The terminal's input ended, say by Ctrl+D, so no one can answer any more. */
export class InputClosed extends Error {
  constructor() {
    super("The terminal's input is closed, so no one can answer.");
  }
}

export interface Terminal {
  input: Readable;
  output: Writable;
  /** Called on Ctrl+C while a question waits: a terminal hands it to the line reader rather than the process. */
  onInterrupt: () => void;
}

/** Asks one question at the terminal and resolves with the line typed, trimmed; fails with InputClosed once input ends. */
export function terminalQuestion({ input, output, onInterrupt }: Terminal) {
  let isClosed = false;
  return async (text: string, signal: AbortSignal) => {
    if (isClosed) throw new InputClosed();
    const lines = createInterface({ input, output });
    lines.on("SIGINT", onInterrupt);
    const closed = new Promise<never>((_, reject) => lines.once("close", () => reject(new InputClosed())));
    try {
      return (await Promise.race([lines.question(text, { signal }), closed])).trim();
    } catch (error) {
      if (error instanceof InputClosed) isClosed = true;
      throw error;
    } finally {
      lines.close();
    }
  };
}

/** The person at the terminal: asked to sign in on the simulator, or to answer the agent. */
export function terminalPerson(terminal: Terminal): Person {
  const question = terminalQuestion(terminal);
  return {
    signIn: async (signal) => {
      try {
        for (;;) {
          const answer = ANSWERS.get((await question(SIGN_IN_PROMPT, signal)).toLowerCase());
          if (answer !== undefined) return answer;
        }
      } catch (error) {
        // Ctrl+C or Ctrl+D: exploring stops, and the map found so far is kept.
        if (signal.aborted || error instanceof InputClosed) return "stop";
        throw error;
      }
    },
    ask: (text, signal) => question(`\nThe agent asks: ${text}\n> `, signal),
  };
}
