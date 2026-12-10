import { cpSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { defineConfig, type Plugin } from "rolldown";
import { z } from "zod";

/**
 * Bundles the `constellation` command into one file, so `@codual/constellation` is the only package to publish.
 * Constellation's own workspace packages go into the bundle, read from their source; the packages in `dependencies`
 * stay outside it, installed by npm next to it.
 */

const WORKSPACE_PACKAGE = /^@codual\/constellation-[a-z]+(?:\/|$)/;
const SOURCE_CONDITION = "source";
/** The built map page, copied beside the command, where `constellation map` serves it from. */
const MAP_PAGE = "../web/dist";

const dependenciesSchema = z.object({ dependencies: z.record(z.string(), z.string()) });
const { dependencies } = dependenciesSchema.parse(JSON.parse(readFileSync("package.json", "utf8")));
const installed = Object.keys(dependencies);

const isBuiltin = (id: string) => id.startsWith("node:") || builtinModules.includes(id);
const isInstalled = (id: string) => installed.some((name) => id === name || id.startsWith(`${name}/`));
const isPath = (id: string) => id.startsWith(".") || id.startsWith("\0") || path.isAbsolute(id);

/**
 * Whether an import stays outside the bundle. A package that is neither Constellation's own nor in `dependencies`
 * stops the build: bundled, it would ship a copy npm can't update; left out, npm wouldn't install it.
 */
function isExternal(id: string): boolean {
  if (isPath(id) || WORKSPACE_PACKAGE.test(id)) return false;
  if (isBuiltin(id) || isInstalled(id)) return true;
  throw new Error(
    `${id} is imported, but it isn't in the dependencies of @codual/constellation. Add it there.`,
  );
}

/** Copies the built map page beside the command. */
function copyMapPage(): Plugin {
  return {
    name: "copy-map-page",
    writeBundle() {
      cpSync(MAP_PAGE, path.join("dist", "web"), { recursive: true });
    },
  };
}

export default defineConfig({
  input: "src/cli.ts",
  platform: "node",
  resolve: { conditionNames: [SOURCE_CONDITION, "import", "node", "default"] },
  external: isExternal,
  // An import nothing resolves, such as a misspelled workspace package, would only fail when the command starts.
  onLog(level, log, handler) {
    if (log.code === "UNRESOLVED_IMPORT") handler("error", log);
    else handler(level, log);
  },
  plugins: [copyMapPage()],
  output: { dir: "dist", format: "esm", codeSplitting: false, cleanDir: true },
});
