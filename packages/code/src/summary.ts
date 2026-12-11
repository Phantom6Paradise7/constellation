import {
  type CodeCoverage,
  coverageText,
  groupBy,
  linkInCode,
  type Screen,
  type Source,
  screenLabel,
  viewTitles,
} from "@codual/constellation-core";
import type { CheckResult } from "./check.js";
import type { ScreenMatch } from "./match.js";

/** More names than this make the line hard to read; the map page lists them all. */
const MAX_NAMES_LISTED = 10;

/** What the check found, for the user: each screen's view, the links found in the code, the screens not reached. */
export function formatCheck({ map, matches, skippedLinks }: CheckResult): string {
  const sure = matches.filter((match) => match.kind === "sure").length;
  const lines = [
    `Matched ${sure} of ${matches.length} screens to their code (texts are read in the code's default language):`,
    ...matches.map(matchLine),
    linksLine(map),
  ];
  if (skippedLinks > 0)
    lines.push(`Left out ${skippedLinks} links the code opens in a way Constellation doesn't read yet.`);
  const code = map.code;
  // A UIKit app's code has no SwiftUI screens to count yet, so there's no count to give.
  if (code !== undefined && code.views > 0) lines.push(coverageLine(code));
  return lines.join("\n");
}

/** The links checked against the code, leaving out the ones the code can't say anything about. */
function linksLine(map: CheckResult["map"]): string {
  const byId = new Map(map.screens.map((screen) => [screen.id, screen]));
  const states = groupBy(map.links, (link) => linkInCode(link, byId));
  const found = states.get("found")?.length ?? 0;
  const checkable = found + (states.get("not found")?.length ?? 0);
  const unchecked = states.get("not checkable")?.length ?? 0;
  return `Found ${found} of ${checkable} checkable links in the code; ${unchecked} can't be checked (ways back, the app's own, changes within one view, an end not matched or in UIKit, or more than one line that could open it).`;
}

function matchLine(match: ScreenMatch): string {
  if (match.kind === "none") return `  ${screenLabel(match.screen)}: ${noViewWords(match.screen)}`;
  const { screen, view, confidence } = match;
  const sureness = `${Math.round(confidence * 100)}%`;
  if (match.kind === "unsure") return `  ${screenLabel(screen)}: not sure (maybe ${view.name}, ${sureness})`;
  const how = match.by === "viewController" ? "by its view controller" : sureness;
  return `  ${screenLabel(screen)}: ${view.name}, ${at(view.source)} (${how})`;
}

/** What the map still lacks of the code's screens, by name, and that the next exploration looks for them. */
function coverageLine(code: CodeCoverage): string {
  if (code.unreached.length === 0) return `${coverageText(code)}.`;
  const names = viewTitles(code.unreached.map((view) => view.view)).slice(0, MAX_NAMES_LISTED);
  const more =
    code.unreached.length > MAX_NAMES_LISTED ? `, and ${code.unreached.length - MAX_NAMES_LISTED} more` : "";
  return `${coverageText(code)}: ${names.join(", ")}${more}. The next exploration looks for them.`;
}

/** A UIKit screen's view controller not found in the code is named, so it can be looked for. */
function noViewWords(screen: Screen): string {
  const controller = screen.controller;
  if (controller?.kind !== "viewController") return "no view found";
  return `its view controller ${controller.name} isn't declared once in the code`;
}

const at = (source: Source) => `${source.file}:${source.line}`;
