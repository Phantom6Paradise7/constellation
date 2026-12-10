import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type CodeCoverage,
  type ConstellationMap,
  compareText,
  FIRST_CURRENT_IDS_VERSION,
  type Link,
  MAP_FILE,
  MAP_VERSION,
  parseMap,
  type Screen,
  serializeMap,
} from "@codual/constellation-core";
import { type CodeApp, type CodeLink, readCode } from "./code-app.js";
import { matchLinks, matchScreens, type ScreenMatch } from "./match.js";
import { controllerTypeNames } from "./uikit/controller-match.js";

export interface CheckResult {
  map: ConstellationMap;
  matches: ScreenMatch[];
  /** Links the code opens in a way Constellation doesn't know, so they were left out. */
  skippedLinks: number;
}

/**
 * The map tied to the code: each screen a view is sure of gets that view and where it's declared, keeping the name
 * exploring gave it; each link the code opens gets that line; and the code's screens not reached yet are listed.
 * Whatever an earlier check found that no longer holds is cleared.
 */
export function checkMap(map: ConstellationMap, code: CodeApp): CheckResult {
  if (map.version < FIRST_CURRENT_IDS_VERSION)
    throw new Error(
      "This map's screen ids come from an older Constellation. Explore again before checking it.",
    );
  const matches = matchScreens(map, code);
  const openings = matchLinks(map.links, matches, code);
  const checked: ConstellationMap = {
    ...map,
    version: MAP_VERSION,
    screens: matches.map(withView),
    links: map.links.map((link) => withCode(link, openings.get(link))),
    code: coverage(map, matches, code),
  };
  return { map: checked, matches, skippedLinks: code.skippedLinks };
}

function withView(match: ScreenMatch): Screen {
  const { source: _source, view: _view, ...runtime } = match.screen;
  if (match.kind !== "sure") return runtime;
  return { ...runtime, source: match.view.source, view: match.view.name };
}

function withCode(link: Link, opening: CodeLink | "ambiguous" | undefined): Link {
  const { source: _source, codeAmbiguous: _ambiguous, ...runtime } = link;
  if (opening === undefined) return runtime;
  return opening === "ambiguous"
    ? { ...runtime, codeAmbiguous: true }
    : { ...runtime, source: opening.source };
}

/** The code's screens and the ones not reached: a start view counts as reached once the app has been seen open. */
function coverage(map: ConstellationMap, matches: readonly ScreenMatch[], code: CodeApp): CodeCoverage {
  const reached = new Set(matches.flatMap((match) => (match.kind === "sure" ? [match.view.id] : [])));
  if (map.screens.length > 0) for (const start of code.starts) reached.add(start);
  return {
    views: code.views.length,
    unreached: code.views
      .filter((view) => !reached.has(view.id))
      .sort((a, b) => compareText(a.source.file, b.source.file) || a.source.line - b.source.line)
      .map((view) => ({
        view: view.name,
        source: view.source,
        openedFrom: code.links
          .filter((link) => link.to === view.id)
          .map((link) => ({
            view: code.names.get(link.from) ?? link.from,
            opening: link.opening,
            source: link.source,
          })),
      })),
  };
}

/** Checks the map in the folder against the app's code there, and writes it back. */
export async function checkProject(folder: string, mapFolder: string): Promise<CheckResult> {
  const mapFile = path.join(mapFolder, MAP_FILE);
  const text = await readFile(mapFile, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error("There's no map to check yet. Run constellation explore first.", { cause: error });
    }
    throw error;
  });
  const map = parseMap(text);
  const result = checkMap(map, await readCode(folder, controllerTypeNames(map)));
  // Written beside it, then renamed over it, so a page reading the map never sees half a file.
  const written = `${mapFile}.${process.pid}.tmp`;
  await writeFile(written, serializeMap(result.map));
  if ((await readFile(mapFile, "utf8")) !== text) {
    await rm(written, { force: true });
    throw new Error(
      "The map changed while it was being checked (is exploring still running?). Check it again.",
    );
  }
  await rename(written, mapFile);
  return result;
}
