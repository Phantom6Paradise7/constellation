import type { User } from "./user.js";

/** A time limit that can be paused, so time spent waiting for the user isn't counted. */
export interface TimeLimit {
  start(): void;
  pause(): void;
  resume(): void;
  clear(): void;
}

export function timeLimit(ms: number, onEnd: () => void): TimeLimit {
  let left = ms;
  let timer: NodeJS.Timeout | undefined;
  let runningSince = 0;
  let started = false;
  let paused = false;
  const run = () => {
    runningSince = Date.now();
    timer = setTimeout(onEnd, left);
  };
  const halt = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    start: () => {
      started = true;
      if (!paused) run();
    },
    pause: () => {
      paused = true;
      if (timer === undefined) return;
      halt();
      left -= Date.now() - runningSince;
    },
    resume: () => {
      paused = false;
      if (started && timer === undefined) run();
    },
    clear: () => {
      started = false;
      halt();
    },
  };
}

/** The user, with the time limit paused while exploring waits for them. */
export function pausingWhileAsked(user: User, limit: TimeLimit): User {
  const paused = async <T>(wait: () => Promise<T>) => {
    limit.pause();
    try {
      return await wait();
    } finally {
      limit.resume();
    }
  };
  return {
    signIn: (signal) => paused(() => user.signIn(signal)),
    ask: (question, signal) => paused(() => user.ask(question, signal)),
  };
}
