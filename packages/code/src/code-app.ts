import { readFile } from "node:fs/promises";
import path from "node:path";
import { groupBy, type Opening, openingSchema, type Source } from "@codual/constellation-core";
import { type AppView, type LayoutNode, readApp, type ScreenRef } from "designlane/read";
import { declarationEnd } from "./declarations.js";
import { type Literal, swiftLiterals } from "./literals.js";
import { type TextIndex, textIndex } from "./texts.js";
import { type Declared, findDeclarations } from "./uikit/find-declarations.js";

/** A screen the app's code declares, with the texts its code writes. */
export interface CodeView {
  id: string;
  name: string;
  source: Source;
  texts: TextIndex;
}

/** Code in one view that opens another, by view id. */
export interface CodeLink {
  from: string;
  to: string;
  opening: Opening;
  source: Source;
  /** The texts written on its line, such as the label of the link that opens it. */
  texts: TextIndex;
}

/** The app's screens as its code declares them, how they open each other, and where its navigation starts. */
export interface CodeApp {
  views: CodeView[];
  links: CodeLink[];
  starts: string[];
  /** Every view's name by id, components included, since a component can open a screen too. */
  names: ReadonlyMap<string, string>;
  /** Links the code opens in a way Constellation doesn't know, left out rather than failing the check. */
  skippedLinks: number;
  /** Where each of the type names asked for is declared as a class or struct, such as a UIKit view controller. */
  declarations: ReadonlyMap<string, readonly Declared[]>;
}

/**
 * Reads the SwiftUI app in the folder with Designlane, and where the classes and structs named `typeNames` are
 * declared; throws when the folder holds no SwiftUI screens and none of those.
 */
export async function readCode(folder: string, typeNames: ReadonlySet<string> = new Set()): Promise<CodeApp> {
  const [app, declarations] = await Promise.all([readApp(folder), findDeclarations(folder, typeNames)]);
  const swiftUI = app.frameworks.find((framework) => framework.framework === "swiftui");
  const screens = swiftUI?.screens.filter((screen) => screen.kind === "screen") ?? [];
  if (screens.length === 0 && declarations.size === 0)
    throw new Error(
      `No screens found in ${folder}: no SwiftUI views, and no UIKit view controllers the map names.`,
    );
  const scanned = swiftUI?.links ?? [];
  const placed = placedParts(app, swiftUI?.screens ?? [], new Set(scanned.map((link) => link.to)));
  const parts = [...placed.values()].flat();
  const files = await readFiles(
    app,
    [...screens, ...scanned, ...parts].map(({ file }) => file),
  );
  const links = codeLinks(scanned, new Map([...files].map(([file, { literals }]) => [file, literals])));
  const literalsOf = (ref: ScreenRef) => ownLiterals(ref, files.get(ref.file));
  return {
    views: screens
      .filter((screen) => !isWidget(files.get(screen.file)))
      .map((screen) => ({
        id: screen.id,
        name: screen.name,
        source: { file: screen.file, line: screen.line },
        texts: textIndex(
          [screen, ...(placed.get(screen.id) ?? [])].flatMap(literalsOf).map((literal) => literal.parts),
        ),
      })),
    links,
    starts: swiftUI?.starts ?? [],
    names: new Map(swiftUI?.screens.map((screen) => [screen.id, screen.name])),
    skippedLinks: scanned.length - links.length,
    declarations,
  };
}

/** A home-screen widget's view, in a file that imports WidgetKit: the app's code, but never a screen to explore. */
const isWidget = (file: ReadFile | undefined) => file !== undefined && WIDGET_IMPORT.test(file.text);
const WIDGET_IMPORT = /^\s*import\s+WidgetKit\b/m;

/**
 * The views each screen places directly in its layout, one level down, that are parts of it rather than screens of
 * their own: not a view Designlane takes for a screen, nor one the code navigates to. So a tab view placing every
 * screen gets none of them, and nothing deeper is ever counted.
 */
function placedParts(
  app: AppView,
  refs: readonly ScreenRef[],
  navigatedTo: ReadonlySet<string>,
): Map<string, ScreenRef[]> {
  const byId = new Map(refs.map((ref) => [ref.id, ref]));
  const isPart = (ref: ScreenRef | undefined): ref is ScreenRef =>
    ref !== undefined && ref.kind === "component" && !navigatedTo.has(ref.id);
  const parts = new Map<string, ScreenRef[]>();
  for (const screen of refs.filter((ref) => ref.kind === "screen")) {
    const layout = app.layoutOf(screen);
    const ids = layout === undefined ? [] : placedIds(layout, screen.id);
    parts.set(screen.id, [...new Set(ids)].map((id) => byId.get(id)).filter(isPart));
  }
  return parts;
}

/** The views placed in a layout, not looking inside them; the screen's own node (its layout's root) is looked in. */
function placedIds(node: LayoutNode, screenId: string): string[] {
  if (node.kind === "view-ref" && node.ref !== undefined && node.ref !== screenId) return [node.ref];
  return node.children.flatMap((child) => placedIds(child, screenId));
}

/** A file's text and the literals in it. */
interface ReadFile {
  text: string;
  literals: Literal[];
}

/** Each file, read once, with its literals. */
async function readFiles(app: AppView, files: readonly string[]): Promise<Map<string, ReadFile>> {
  const entries = await Promise.all(
    [...new Set(files)].map(async (file) => {
      const text = await readFile(path.join(app.root, file), "utf8");
      const localized = (app.stringsIn(file, text) ?? []).flatMap((use) =>
        use.kind === "localized" && use.text !== null ? [{ parts: [use.text], line: use.span.line }] : [],
      );
      const read: ReadFile = { text, literals: [...swiftLiterals(text), ...localized] };
      return [file, read] as const;
    }),
  );
  return new Map(entries);
}

/**
 * The literals the screen's own declaration writes, within its body. The views it draws, the other types in its file
 * and its previews are left out, so a view holding every screen (a tab view) isn't borne out by them.
 */
function ownLiterals(screen: ScreenRef, file: ReadFile | undefined): Literal[] {
  if (file === undefined) return [];
  const end = declarationEnd(file.text, screen.line);
  if (end === undefined) return [];
  return file.literals.filter((literal) => literal.line >= screen.line && literal.line <= end);
}

/** A link as Designlane reads it. */
interface ScannedLink {
  from: string;
  to: string;
  opening: string;
  file: string;
  line: number;
}

/** The code's links, each with the texts on its line; one opened in a way Constellation doesn't know is left out. */
export function codeLinks(
  scanned: readonly ScannedLink[],
  literals: ReadonlyMap<string, Literal[]>,
): CodeLink[] {
  const all = [...literals].flatMap(([file, each]) => each.map((literal) => ({ file, literal })));
  const byLine = groupBy(all, ({ file, literal }) => `${file}:${literal.line}`);
  return scanned.flatMap((link) => {
    const opening = openingSchema.safeParse(link.opening);
    if (!opening.success) return [];
    const onLine = (byLine.get(`${link.file}:${link.line}`) ?? []).map(({ literal }) => literal);
    const source = { file: link.file, line: link.line };
    return [
      {
        from: link.from,
        to: link.to,
        opening: opening.data,
        source,
        texts: textIndex(onLine.map((literal) => literal.parts)),
      },
    ];
  });
}
