import { createInterface } from "node:readline/promises";
import type { Readable, Writable } from "node:stream";
import type { Person, SignInAnswer } from "@codual/constellation-explore";

export const SIGN_IN_PROMPT = `
This screen asks for a password, and Constellation never types one.
Sign in on the simulator yourself: the password, submit, and any code it asks for.
Press Enter to carry on exploring, S to skip this screen, or Q to stop: `;
const RETRY_PROMPT = "Press Enter once you're signed in, S to skip this screen, or Q to stop: ";
const ANSWERS: ReadonlyMap<string, SignInAnswer> = new Map([
  ["", "signed-in"],
  ["s", "skip"],
  ["q", "stop"],
]);

/** The terminal's input ended, say by Ctrl+D, so no one can answer any more. */
class InputClosed extends Error {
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

/** The person at the terminal: asked to sign in on the simulator, or to answer the agent. */
export function terminalPerson({ input, output, onInterrupt }: Terminal): Person {
  let isClosed = false;
  const question = async (text: string, signal: AbortSignal) => {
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
  return {
    signIn: async (signal) => {
      try {
        let answer = ANSWERS.get((await question(SIGN_IN_PROMPT, signal)).toLowerCase());
        while (answer === undefined)
          answer = ANSWERS.get((await question(RETRY_PROMPT, signal)).toLowerCase());
        return answer;
      } catch (error) {
        if (signal.aborted || error instanceof InputClosed) return "stop";
        throw error;
      }
    },
    ask: (text, signal) => question(`\nThe agent asks: ${text}\n> `, signal),
  };
}
