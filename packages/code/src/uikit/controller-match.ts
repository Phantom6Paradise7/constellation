import type { ConstellationMap, ControllerName, Screen } from "@codual/constellation-core";
import type { CodeApp, CodeView } from "../code-app.js";
import type { ScreenMatch } from "../match.js";
import { textIndex } from "../texts.js";
import type { Declared } from "./find-declarations.js";
import type { Hosted } from "./type-declarations.js";

/** The class and struct names the map's view controllers name, to look for in the code. */
export function controllerTypeNames(map: ConstellationMap): Set<string> {
  return new Set(map.screens.flatMap((screen) => typeNameOf(screen.controller) ?? []));
}

/**
 * The screen's view by the view controller the app showed it with, when that tells: the one class declaring a UIKit
 * view controller (or, for a hosting controller class, the one SwiftUI view it shows), or the one SwiftUI view
 * SwiftUI's own hosting controller hosts. Either declared more than once, or a view
 * controller declared nowhere, matches `none`, so it's never tied to the wrong code. Undefined when the controller
 * doesn't tell (a SwiftUI view declared nowhere, a name not read, or none asked), to match by the screen's texts
 * instead.
 */
export function matchByController(screen: Screen, code: CodeApp): ScreenMatch | undefined {
  const controller = screen.controller;
  if (controller === undefined || controller.kind === "unresolved") return undefined;
  // A view controller is a class; a SwiftUI view is a struct.
  const kind = controller.kind === "viewController" ? "class" : "struct";
  // UIKit names a Swift class with its module (`Notes.ListViewController`), one renamed with `@objc(Name)` by that alone.
  const isRenamed = controller.kind === "viewController" && controller.module === undefined;
  const declared = (code.declarations.get(controller.name) ?? []).filter(
    (each) => each.kind === kind && (each.swiftName !== controller.name) === isRenamed,
  );
  if (declared.length > 1) return { kind: "none", screen };
  const [only] = declared;
  const swiftUIView = controller.kind === "swiftUIView" ? onlyOne(code.views, controller.name) : undefined;
  const view =
    swiftUIView ??
    hostedView(only, controller, code) ??
    (only === undefined ? undefined : declaredView(only));
  if (view !== undefined) return { kind: "sure", by: "viewController", screen, view, confidence: 1 };
  return controller.kind === "viewController" ? { kind: "none", screen } : undefined;
}

/**
 * The SwiftUI view a hosting controller class shows: the one its declaration names, or, when it hosts its own type
 * parameter, the type the running app gave it. Only one of the code's SwiftUI views counts, so a model never does.
 */
function hostedView(
  declared: Declared | undefined,
  controller: ControllerName,
  code: CodeApp,
): CodeView | undefined {
  const name = hostedName(declared?.hosts, controller);
  return name === undefined ? undefined : onlyOne(code.views, name);
}

function hostedName(hosts: Hosted | undefined, controller: ControllerName): string | undefined {
  if (hosts?.kind === "view") return hosts.name;
  if (hosts?.kind === "typeParameter" && controller.kind === "viewController") return controller.typeArgument;
  return undefined;
}

function typeNameOf(controller: ControllerName | undefined): string | undefined {
  return controller === undefined || controller.kind === "unresolved" ? undefined : controller.name;
}

function onlyOne(views: readonly CodeView[], name: string): CodeView | undefined {
  const named = views.filter((view) => view.name === name);
  return named.length === 1 ? named[0] : undefined;
}

/** A class or struct found by name, as a view: its texts aren't read, since its name already says which it is. */
function declaredView({ swiftName, file, line }: Declared): CodeView {
  return { id: `${file}:${line}`, name: swiftName, source: { file, line }, texts: textIndex([]) };
}
