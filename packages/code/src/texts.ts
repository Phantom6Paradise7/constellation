/** A literal with interpolations needs this many fixed characters to match anything, so `"\(count)"` matches nothing. */
const MIN_FIXED_LENGTH = 3;

/** The texts a view's code writes, for asking whether a screen's title, id or label is among them. */
export interface TextIndex {
  exact: ReadonlySet<string>;
  /** Literals with interpolations, as their fixed parts: `"hand-size-\(size)"` is `["hand-size-", ""]`. */
  templates: readonly (readonly string[])[];
}

/** Case, spacing at the ends and runs of spaces don't tell two texts apart. */
export const normalized = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function textIndex(literals: readonly (readonly string[])[]): TextIndex {
  const exact = new Set<string>();
  const templates: string[][] = [];
  for (const parts of literals) {
    if (parts.length === 1) {
      const [only = ""] = parts;
      if (normalized(only) !== "") exact.add(normalized(only));
    } else if (parts.join("").trim().length >= MIN_FIXED_LENGTH) {
      templates.push(parts.map((part) => part.replace(/\s+/g, " ").toLowerCase()));
    }
  }
  return { exact, templates };
}

export const hasText = (index: TextIndex, text: string): boolean => {
  const wanted = normalized(text);
  return index.exact.has(wanted) || index.templates.some((parts) => fillsTemplate(parts, wanted));
};

/** Whether the text is the template with something (at least a character) in each of its gaps. */
function fillsTemplate(parts: readonly string[], text: string): boolean {
  const [first = "", ...rest] = parts;
  if (!text.startsWith(first)) return false;
  let at = first.length;
  for (const [index, part] of rest.entries()) {
    const isLast = index === rest.length - 1;
    const found = isLast ? text.length - part.length : text.indexOf(part, at + 1);
    if (found < at + 1 || (isLast && !text.endsWith(part))) return false;
    at = found + part.length;
  }
  return true;
}
