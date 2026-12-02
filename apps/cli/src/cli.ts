#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { check } from "./check.js";
import { explore } from "./explore.js";
import { map } from "./map.js";
import { asksForHelp, errorMessage, reply } from "./reply.js";
import { run } from "./run.js";

const packageSchema = z.object({ version: z.string() });

const COMMANDS: ReadonlyMap<string, (args: readonly string[]) => Promise<void>> = new Map([
  ["run", run],
  ["explore", explore],
  ["check", check],
  ["map", map],
]);

const args = process.argv.slice(2);
const [command = "", ...rest] = args;
const runCommand = asksForHelp(args) ? undefined : COMMANDS.get(command);
if (runCommand !== undefined) {
  await runCommand(rest).catch((error: unknown) => {
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 1;
  });
} else {
  const packageText = await readFile(new URL("../package.json", import.meta.url), "utf8");
  const result = reply(args, packageSchema.parse(JSON.parse(packageText)).version);
  if (result.ok) {
    process.stdout.write(`${result.text}\n`);
  } else {
    process.stderr.write(`${result.error}\n`);
    process.exitCode = 1;
  }
}
