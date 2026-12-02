/** What the person chose at a screen that asks for a password. */
export type SignInAnswer = "signed-in" | "skip" | "stop";

/** The person running the exploration, asked in their terminal while exploring waits. */
export interface Person {
  /** Asks them to sign in on the simulator themselves; resolves "stop" once `signal` aborts or they can't answer. */
  signIn(signal: AbortSignal): Promise<SignInAnswer>;
  /** Asks them one short question from the agent, and resolves with their answer. */
  ask(question: string, signal: AbortSignal): Promise<string>;
}
