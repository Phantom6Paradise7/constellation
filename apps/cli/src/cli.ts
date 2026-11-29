#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { explore } from "./explore.js";
import { reply } from "./reply.js";
import { run } from "./run.js";

const packageSchema = z.object({ version: z.string() });

const [command, ...rest] = process.argv.slice(2);
if (command === "run" || command === "explore") {
  await (command === "run" ? run : explore)(rest).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
} else {
  const packageText = await readFile(new URL("../package.json", import.meta.url), "utf8");
  const result = reply(process.argv.slice(2), packageSchema.parse(JSON.parse(packageText)).version);
  if (result.ok) {
    process.stdout.write(`${result.text}\n`);
  } else {
    process.stderr.write(`${result.error}\n`);
    process.exitCode = 1;
  }
}
