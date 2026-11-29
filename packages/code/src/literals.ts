/** A string literal in Swift code: its text around each interpolation (`"Hi \(name)!"` is `["Hi ", "!"]`), and its line. */
export interface Literal {
  parts: string[];
  line: number;
}

/** Longer literals are prose or data, not a label a screen shows; they are skipped rather than cut. */
const MAX_LITERAL_LENGTH = 300;
/** Literals nested in interpolations deeper than this are skipped, so hostile code can't exhaust the stack. */
const MAX_DEPTH = 8;

/** Where a read literal ends, just after its closing quote, and its parts; undefined parts when it can't be read. */
interface Read {
  parts: string[] | undefined;
  end: number;
}

/**
 * Every single-line string literal in Swift source, in one pass. Comments (nested ones too) and multi-line (`"""`)
 * strings are skipped, and so is any literal that doesn't close on its line, runs too long or nests too deep: what
 * isn't read fully isn't guessed at.
 */
export function swiftLiterals(text: string): Literal[] {
  const literals: Literal[] = [];
  let line = 1;
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    let end = at + 1;
    if (text.startsWith("//", at)) {
      end = indexOrEnd(text, "\n", at);
    } else if (text.startsWith("/*", at)) {
      end = blockCommentEnd(text, at + 2);
    } else if (text.startsWith('"""', at)) {
      end = indexOrEnd(text, '"""', at + 3) + 3;
    } else if (char === '"') {
      const read = readLiteral(text, at + 1, 0);
      if (read.parts !== undefined && read.parts.join("").length <= MAX_LITERAL_LENGTH)
        literals.push({ parts: read.parts, line });
      end = read.end;
    }
    line += countLines(text, at, end);
    at = end;
  }
  return literals;
}

/** Just after the comment or string literal starting at `at`; undefined when none starts there. */
export function nonCodeEnd(text: string, at: number): number | undefined {
  if (text.startsWith("//", at)) return indexOrEnd(text, "\n", at);
  if (text.startsWith("/*", at)) return blockCommentEnd(text, at + 2);
  if (text.startsWith('"""', at)) return indexOrEnd(text, '"""', at + 3) + 3;
  if (text[at] === '"') return readLiteral(text, at + 1, 0).end;
  return undefined;
}

/** Reads a literal from just after its opening quote to its closing quote, or to the end of its line. */
function readLiteral(text: string, start: number, depth: number): Read {
  const parts: string[] = [];
  let part = "";
  let at = start;
  while (at < text.length) {
    const char = text[at];
    if (char === "\n") return { parts: undefined, end: at };
    if (char === '"') return { parts: [...parts, part], end: at + 1 };
    if (text.startsWith("\\(", at)) {
      const end = interpolationEnd(text, at + 2, depth);
      if (end === undefined) return { parts: undefined, end: indexOrEnd(text, "\n", at) };
      parts.push(part);
      part = "";
      at = end;
    } else if (char === "\\") {
      part += text[at + 1] ?? "";
      at += 2;
    } else {
      part += char;
      at += 1;
    }
  }
  return { parts: undefined, end: at };
}

/** Just after the `)` that closes an interpolation, skipping literals inside it; undefined when it doesn't close. */
function interpolationEnd(text: string, start: number, depth: number): number | undefined {
  let parens = 1;
  let at = start;
  while (at < text.length) {
    const char = text[at];
    if (char === "\n") return undefined;
    if (char === '"') {
      if (depth + 1 > MAX_DEPTH) return undefined;
      const inner = readLiteral(text, at + 1, depth + 1);
      if (inner.parts === undefined) return undefined;
      at = inner.end;
      continue;
    }
    if (char === "(") parens += 1;
    if (char === ")") parens -= 1;
    if (parens === 0) return at + 1;
    at += 1;
  }
  return undefined;
}

/** Just after the `*\/` closing a block comment, counting the comments nested in it as Swift does. */
function blockCommentEnd(text: string, start: number): number {
  let depth = 1;
  let at = start;
  while (at < text.length) {
    if (text.startsWith("/*", at)) {
      depth += 1;
      at += 2;
    } else if (text.startsWith("*/", at)) {
      depth -= 1;
      at += 2;
      if (depth === 0) return at;
    } else {
      at += 1;
    }
  }
  return text.length;
}

function indexOrEnd(text: string, search: string, from: number): number {
  const index = text.indexOf(search, from);
  return index === -1 ? text.length : index;
}

function countLines(text: string, from: number, to: number): number {
  let count = 0;
  for (let at = from; at < to && at < text.length; at += 1) if (text[at] === "\n") count += 1;
  return count;
}
