import { nonCodeEnd } from "./literals.js";

/**
 * The last line of the declaration starting on `line`: the line of the `}` closing its body, braces in comments and
 * strings not counted. Undefined when its body never closes, so nothing is read as its.
 */
export function declarationEnd(text: string, line: number): number | undefined {
  let at = lineStart(text, line);
  let depth = 0;
  let current = line;
  while (at < text.length) {
    const skipped = nonCodeEnd(text, at);
    const end = skipped ?? at + 1;
    const char = text[at];
    if (skipped === undefined && char === "{") depth += 1;
    if (skipped === undefined && char === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0) return current;
    }
    for (let each = at; each < end && each < text.length; each += 1) if (text[each] === "\n") current += 1;
    at = end;
  }
  return undefined;
}

function lineStart(text: string, line: number): number {
  let at = 0;
  for (let count = 1; count < line; count += 1) {
    const next = text.indexOf("\n", at);
    if (next === -1) return text.length;
    at = next + 1;
  }
  return at;
}
