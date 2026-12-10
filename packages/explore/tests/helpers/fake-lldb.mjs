#!/usr/bin/env node
// A stand-in for Apple's debugger: echoes each command as lldb does and answers the few Constellation sends.
// FAKE_LLDB picks how it behaves: "app" (default), "no-process", "silent-attach", "silent-ask", "silent-quit" or "stuck-paused".
import { createInterface } from "node:readline";

const mode = process.env.FAKE_LLDB ?? "app";
const HIERARCHY = [
  "<UINavigationController: 0x1>, state: appeared, view: <UILayoutContainerView: 0x2>",
  "   | <Notes.NoteViewController: 0x3>, state: appeared, view: <UIView: 0x4>",
];
const say = (line) => process.stdout.write(`${line}\n`);
let attachedTo;
let isHung = false;
let hasAsked = false;

createInterface({ input: process.stdin }).on("line", (command) => {
  if (isHung) return;
  if (command === "quit" && mode !== "silent-quit") process.exit(0);
  const silent =
    (mode === "silent-attach" && command.startsWith("process attach")) ||
    (mode === "silent-ask" && command === "process interrupt") ||
    (mode === "silent-quit" && command === "quit");
  if (silent) {
    // Hangs as a stuck debugger does, until it is killed.
    isHung = true;
    setInterval(() => undefined, 1_000);
    return;
  }
  say(`(lldb) ${command}`);
  const processId = /^process attach --pid (\d+)$/.exec(command)?.[1];
  if (processId !== undefined && mode === "no-process")
    process.stderr.write("error: attach failed: no such process\n");
  else if (processId !== undefined) {
    attachedTo = processId;
    say(`Process ${processId} stopped`);
  }
  if (attachedTo === undefined) return;
  const isStuckPaused = mode === "stuck-paused" && command === "process continue" && hasAsked;
  if (command === "process continue" && !isStuckPaused) say(`Process ${attachedTo} resuming`);
  if (command === "process interrupt") hasAsked = true;
  if (command.startsWith("expr ")) for (const line of HIERARCHY) say(line);
  if (command === "process detach") say(`Process ${attachedTo} detached`);
});
