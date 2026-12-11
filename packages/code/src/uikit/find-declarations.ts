import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Source } from "@codual/constellation-core";
import { listSwiftFiles } from "./swift-files.js";
import { type Hosted, type TypeKind, typeDeclarations } from "./type-declarations.js";

/** Where a class or struct is declared, the name its code writes, and what it hosts, when it's a hosting controller. */
export interface Declared extends Source {
  kind: TypeKind;
  swiftName: string;
  hosts?: Hosted;
}

/** Where each of the names is declared as a class or struct in the folder's Swift files; a name declared nowhere is left out. */
export async function findDeclarations(
  folder: string,
  names: ReadonlySet<string>,
): Promise<Map<string, Declared[]>> {
  const found = new Map<string, Declared[]>();
  if (names.size === 0) return found;
  for (const file of await listSwiftFiles(folder)) {
    const text = await readFile(path.join(folder, file), "utf8");
    for (const { name, line, ...declaration } of typeDeclarations(text)) {
      if (!names.has(name)) continue;
      const declared = found.get(name) ?? [];
      declared.push({ ...declaration, file, line });
      found.set(name, declared);
    }
  }
  return found;
}
