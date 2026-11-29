import { coverageText, groupBy, linkInCode, type Source, viewTitle } from "@codual/constellation-core";
import type { CheckResult } from "./check.js";
import type { ScreenMatch } from "./match.js";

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
  if (code !== undefined) {
    lines.push(`${coverageText(code)}.`);
    if (code.unreached.length > 0) lines.push("Not reached yet:");
    for (const view of code.unreached) {
      const openers = view.openedFrom.map((opener) => `${opener.opening} from ${opener.view}`).join(", ");
      lines.push(
        `  ${viewTitle(view.view)}, ${at(view.source)} (${openers || "no link to it found in the code"})`,
      );
    }
  }
  return lines.join("\n");
}

/** The links checked against the code, leaving out the ones the code can't say anything about. */
function linksLine(map: CheckResult["map"]): string {
  const byId = new Map(map.screens.map((screen) => [screen.id, screen]));
  const states = groupBy(map.links, (link) => linkInCode(link, byId));
  const found = states.get("found")?.length ?? 0;
  const checkable = found + (states.get("not found")?.length ?? 0);
  const unchecked = states.get("not checkable")?.length ?? 0;
  return `Found ${found} of ${checkable} checkable links in the code; ${unchecked} can't be checked (ways back, the app's own, changes within one view, an end not matched, or more than one line that could open it).`;
}

function matchLine(match: ScreenMatch): string {
  if (match.kind === "none") return `  ${match.screen.name}: no view found`;
  const { screen, view, confidence } = match;
  const sureness = `${Math.round(confidence * 100)}%`;
  if (match.kind === "unsure") return `  ${screen.name}: not sure (maybe ${view.name}, ${sureness})`;
  return `  ${screen.name}: ${view.name}, ${at(view.source)} (${sureness})`;
}

const at = (source: Source) => `${source.file}:${source.line}`;
