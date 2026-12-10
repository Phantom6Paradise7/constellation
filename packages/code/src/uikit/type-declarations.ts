import { nonCodeEnd } from "../literals.js";

/** A class or struct the code declares, by name, and the line its declaration starts on. */
export interface TypeDeclaration {
  kind: TypeKind;
  name: string;
  line: number;
}

export type TypeKind = "class" | "struct";

/** `class Name` or `struct Name`, read where it starts, after any modifiers such as `final` or `public`. */
const DECLARATION = /(class|struct)\s+([\p{L}_][\p{L}\p{N}_]*)/uy;
/** What follows `class` in a class member (`class func make()`) rather than a class. */
const MEMBER_WORDS: ReadonlySet<string> = new Set(["func", "var", "let", "subscript"]);
/** A word just before the keyword, so `subclass Name` or `myclass Name` isn't read as one. */
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Every class and struct declared in Swift source, nested ones too, in the order written. Comments and string literals
 * are skipped, so a name written in them isn't read as declared.
 */
export function typeDeclarations(text: string): TypeDeclaration[] {
  const declarations: TypeDeclaration[] = [];
  let line = 1;
  let at = 0;
  while (at < text.length) {
    const skipped = nonCodeEnd(text, at);
    const end = skipped ?? at + 1;
    if (skipped === undefined && !WORD_CHAR.test(text[at - 1] ?? "")) {
      const declared = declaredAt(text, at);
      if (declared !== undefined) declarations.push({ ...declared, line });
    }
    for (let each = at; each < end && each < text.length; each += 1) if (text[each] === "\n") line += 1;
    at = end;
  }
  return declarations;
}

function declaredAt(text: string, at: number): Omit<TypeDeclaration, "line"> | undefined {
  DECLARATION.lastIndex = at;
  const [, kind, name] = DECLARATION.exec(text) ?? [];
  if (kind !== "class" && kind !== "struct") return undefined;
  return name === undefined || MEMBER_WORDS.has(name) ? undefined : { kind, name };
}
