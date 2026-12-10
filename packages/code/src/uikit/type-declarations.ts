import { nonCodeEnd } from "../literals.js";

/**
 * A class or struct the code declares: the name the app knows it by, the name its code writes (different only for a
 * class renamed with `@objc(Name)`), and the line its declaration starts on.
 */
export interface TypeDeclaration {
  kind: TypeKind;
  name: string;
  swiftName: string;
  line: number;
}

export type TypeKind = "class" | "struct";

/** `class Name` or `struct Name`, read where it starts, after any modifiers such as `final` or `public`. */
const DECLARATION = /(class|struct)\s+([\p{L}_][\p{L}\p{N}_]*)/uy;
/** What follows `class` in a class member (`class func make()`, `class final func make()`) rather than a class. */
const MEMBER_WORDS: ReadonlySet<string> = new Set([
  "func",
  "var",
  "let",
  "subscript",
  "final",
  "override",
  "dynamic",
]);
/**
 * `@objc(Name) class SwiftName`, after which the app knows the class by `Name`, read where it starts, through other
 * attributes (`@MainActor`, `@available(iOS 15, *)`) and modifiers between them.
 */
const OBJC_RENAME =
  /(?<beforeClass>@objc\(\s*(?<name>[\p{L}_][\p{L}\p{N}_]*)\s*\)(?:\s+(?:@[\p{L}_][\p{L}\p{N}_]*(?:\([^)\n]*\))?|public|open|final|internal|fileprivate|private|package))*\s+)class\s+(?<swiftName>[\p{L}_][\p{L}\p{N}_]*)/uy;
/** A word just before the keyword, so `subclass Name` or `myclass Name` isn't read as one. */
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Every class and struct declared in Swift source, nested ones too, in the order written. A class renamed with
 * `@objc(Name)` is declared under both names, on its `class` line. Comments and string literals are skipped, so a name
 * written in them isn't read as declared.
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
      const renamed = renameAt(text, at);
      if (renamed !== undefined) {
        const { name, swiftName, lines } = renamed;
        declarations.push({ kind: "class", name, swiftName, line: line + lines });
      }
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
  return name === undefined || MEMBER_WORDS.has(name) ? undefined : { kind, name, swiftName: name };
}

/**
 * The name `@objc(Name)` gives the class declared after it, and how many lines down its `class` keyword is. Undefined
 * when it gives the class its own name, which is declared already.
 */
function renameAt(text: string, at: number): { name: string; swiftName: string; lines: number } | undefined {
  OBJC_RENAME.lastIndex = at;
  const { beforeClass, name, swiftName } = OBJC_RENAME.exec(text)?.groups ?? {};
  if (beforeClass === undefined || name === undefined || swiftName === undefined) return undefined;
  if (name === swiftName || MEMBER_WORDS.has(swiftName)) return undefined;
  return { name, swiftName, lines: beforeClass.split("\n").length - 1 };
}
