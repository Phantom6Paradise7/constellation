import type { Link, Screen } from "./schema.js";

/** A way back and the app's own `auto` link aren't one view opening another. */
export const opensAView = (link: Link) => link.kind !== "back" && link.kind !== "auto";

/**
 * What the code check says of a link: the code opens it (`found`), it doesn't (`not found`), or it couldn't tell
 * (`not checkable`): a way back, the app's own link, a change within one view, an end no view was sure of, or a link
 * the code opens on several lines with nothing to tell which.
 */
export type LinkInCode = "found" | "not found" | "not checkable";

export function linkInCode(link: Link, byId: ReadonlyMap<string, Screen>): LinkInCode {
  if (link.source !== undefined) return "found";
  if (link.codeAmbiguous === true) return "not checkable";
  const from = byId.get(link.from)?.source;
  const to = byId.get(link.to)?.source;
  const isOneView = from?.file === to?.file && from?.line === to?.line;
  if (!opensAView(link) || from === undefined || to === undefined || isOneView) return "not checkable";
  return "not found";
}
