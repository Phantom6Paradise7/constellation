import type { ControllerName } from "@codual/constellation-core";
import { readGenericClass, readHostedView, readTypeArgument } from "./encoded-swift-name.js";

/**
 * Reads a class name as UIKit prints it: `Notes.NoteViewController` for a Swift class, `NoteViewController` for an
 * Objective-C or `@objc(NoteViewController)` one, Swift's encoded name (a "mangled" name) for a generic Swift class.
 */
export function readControllerName(className: string): ControllerName {
  if (!isEncodedSwiftName(className)) return { kind: "viewController", ...splitModule(className) };
  const controller = readGenericClass(className);
  if (controller === undefined) return { kind: "unresolved", rawName: className };
  const { module, name } = controller;
  if (module !== "SwiftUI" || name !== "UIHostingController") {
    // The app's own generic class may host a view; only the code can tell whether its type is one.
    const typeArgument = readTypeArgument(controller)?.name;
    return { kind: "viewController", module, name, ...(typeArgument === undefined ? {} : { typeArgument }) };
  }
  const view = readHostedView(controller.rest);
  if (view === undefined) return { kind: "unresolved", rawName: className };
  return { kind: "swiftUIView", module: view.module, name: view.name };
}

function isEncodedSwiftName(className: string): boolean {
  return className.startsWith("_Tt");
}

function splitModule(className: string): { name: string; module?: string } {
  const dot = className.indexOf(".");
  if (dot === -1) return { name: className };
  return { module: className.slice(0, dot), name: className.slice(dot + 1) };
}
