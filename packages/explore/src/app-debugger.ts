import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

/**
 * UIKit's description of the app's view controllers, which names the one on screen. A private, debug-only method:
 * the runner builds apps for debugging.
 */
const PRINT_HIERARCHY =
  "expr -l objc -O -- [[[[UIApplication sharedApplication] keyWindow] rootViewController] _printHierarchy]";
/**
 * Sent after each batch of commands. The debugger echoes each command as it runs it, so the echo of this comment
 * means the batch is done, and one batch's reply is never read as the next one's.
 */
const REPLY_END = "# constellation: reply end";
const ECHOED_REPLY_END = `(lldb) ${REPLY_END}`;
const MAX_ERROR_LENGTH = 2_000;

/** The app, held by Apple's debugger, which lets it run except while it is asked something. */
export interface AppDebugger {
  /**
   * The debugger's reply when asked for the app's view controllers, in which UIKit lists them; undefined when the
   * debugger didn't answer.
   */
  printHierarchy(): Promise<string | undefined>;
  /** Lets the app run on its own again and ends the debugger. Safe to call more than once. */
  detach(): Promise<void>;
}

export type DebuggerStart =
  | { kind: "attached"; appDebugger: AppDebugger }
  | { kind: "failed"; reason: string };

export interface DebuggerOptions {
  /** Apple's debugger, or a stand-in for tests. */
  program?: string;
  /** Attaching pauses the app while the debugger reads it, which takes seconds on a busy Mac. */
  attachTimeoutMs?: number;
  askTimeoutMs?: number;
  /** Stops the debugger, which lets the app run on its own. */
  signal?: AbortSignal;
}

type Reply = { kind: "reply"; lines: string[] } | { kind: "timed-out" } | { kind: "ended" };

/**
 * Attaches Apple's debugger to the running app `processId` and lets the app carry on. A debugger that doesn't answer
 * in time is stopped; the app keeps running without it.
 */
export async function attachDebugger(
  processId: number,
  { program = "lldb", attachTimeoutMs = 60_000, askTimeoutMs = 15_000, signal }: DebuggerOptions = {},
): Promise<DebuggerStart> {
  const lldb = spawn(program, ["--no-lldbinit", "--no-use-colors"], { stdio: ["pipe", "pipe", "pipe"] });
  const replies = readReplies(lldb.stdout);
  let errorOutput = "";
  lldb.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    errorOutput = (errorOutput + chunk).slice(-MAX_ERROR_LENGTH);
  });
  let startError: NodeJS.ErrnoException | undefined;
  lldb.on("error", (error) => {
    startError = error;
  });
  // Writing to a debugger that has exited is answered by `replies` ending, not by this error.
  lldb.stdin.on("error", () => undefined);
  const exited = new Promise<void>((resolve) => lldb.on("close", () => resolve()));
  let isStopped = false;
  const stop = () => {
    isStopped = true;
    lldb.kill("SIGKILL");
  };
  if (signal?.aborted === true) stop();
  signal?.addEventListener("abort", stop, { once: true });
  void exited.then(() => signal?.removeEventListener("abort", stop));
  /** The debugger's reply to `commands`; undefined, with the debugger stopped, when it doesn't come in time. */
  const send = async (commands: readonly string[], timeoutMs: number): Promise<string[] | undefined> => {
    if (isStopped) return undefined;
    lldb.stdin.write(`${[...commands, REPLY_END].join("\n")}\n`);
    const reply = await replies.next(timeoutMs);
    if (reply.kind === "reply") return reply.lines;
    // A late reply would be read as the next question's, so the debugger isn't asked again.
    stop();
    return undefined;
  };
  // One batch at a time, each timed from when it is sent, so a slow one doesn't use up the next one's time.
  let lastBatch: Promise<unknown> = Promise.resolve();
  const ask = (commands: readonly string[], timeoutMs: number): Promise<string[] | undefined> => {
    const batch = lastBatch.then(() => send(commands, timeoutMs));
    lastBatch = batch;
    return batch;
  };
  const resumed = `Process ${processId} resuming`;

  const attached = await ask(
    [
      "settings set target.preload-symbols false",
      "settings set auto-confirm true",
      `process attach --pid ${processId}`,
      "process continue",
    ],
    attachTimeoutMs,
  );
  if (attached === undefined || !attached.includes(resumed)) {
    stop();
    // Its error output can come after its reply, and has all come once it has exited.
    await exited;
    return { kind: "failed", reason: attachFailure(startError, errorOutput) };
  }

  let detaching: Promise<void> | undefined;
  return {
    kind: "attached",
    appDebugger: {
      printHierarchy: async () => {
        if (detaching !== undefined) return undefined;
        const lines = await ask(["process interrupt", PRINT_HIERARCHY, "process continue"], askTimeoutMs);
        if (lines === undefined) return undefined;
        // Stopping the debugger lets the app run again, so it is never left paused.
        if (!lines.includes(resumed)) {
          stop();
          return undefined;
        }
        return lines.join("\n");
      },
      detach: () => {
        detaching ??= (async () => {
          await ask(["process detach"], askTimeoutMs);
          if (!isStopped) {
            lldb.stdin.end("quit\n");
            if ((await replies.next(askTimeoutMs)).kind !== "ended") stop();
          }
          await exited;
        })();
        return detaching;
      },
    },
  };
}

/** Why attaching failed: the debugger couldn't start, or it said why, such as `error: attach failed: no such process`. */
function attachFailure(startError: NodeJS.ErrnoException | undefined, errorOutput: string): string {
  if (startError?.code === "ENOENT") return "Apple's debugger (lldb) wasn't found. It comes with Xcode.";
  if (startError !== undefined) return `Apple's debugger (lldb) couldn't start: ${startError.message}`;
  return errorOutput.trim() || "The debugger didn't attach in time.";
}

/** Hands out the debugger's output a batch at a time, each batch ending at the echo of `REPLY_END`. */
function readReplies(output: NodeJS.ReadableStream): { next(timeoutMs: number): Promise<Reply> } {
  const ready: Reply[] = [];
  const waiting: ((reply: Reply) => void)[] = [];
  let lines: string[] = [];
  let hasEnded = false;
  const hand = (reply: Reply) => {
    const waiter = waiting.shift();
    if (waiter === undefined) ready.push(reply);
    else waiter(reply);
  };
  const reader = createInterface({ input: output });
  reader.on("line", (line) => {
    if (line.trim() !== ECHOED_REPLY_END) {
      lines.push(line);
      return;
    }
    hand({ kind: "reply", lines });
    lines = [];
  });
  reader.on("close", () => {
    hasEnded = true;
    for (const waiter of waiting.splice(0)) waiter({ kind: "ended" });
  });
  const next = (timeoutMs: number) => {
    const reply = ready.shift();
    if (reply !== undefined) return Promise.resolve(reply);
    if (hasEnded) return Promise.resolve<Reply>({ kind: "ended" });
    return new Promise<Reply>((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      const answer = (reply: Reply) => {
        clearTimeout(timer);
        resolve(reply);
      };
      timer = setTimeout(() => {
        waiting.splice(waiting.indexOf(answer), 1);
        resolve({ kind: "timed-out" });
      }, timeoutMs);
      waiting.push(answer);
    });
  };
  return { next };
}
