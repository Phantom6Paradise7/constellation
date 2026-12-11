import { z } from "zod";

/** An image in the map's folder, named by the SHA-256 of its bytes so the same screenshot is stored once. */
const IMAGE_PATH = /^images\/[0-9a-f]{64}\.webp$/;

export const platformSchema = z.enum(["ios", "android", "react-native"]);
/** `overlay` is a menu, context menu, action sheet or popover open over the screen. */
export const stateKindSchema = z.enum(["default", "loading", "empty", "error", "overlay", "other"]);
/** `auto` is a link the app follows by itself, such as from its launch screen to the first screen. */
export const linkKindSchema = z.enum(["push", "sheet", "tab", "back", "deeplink", "auto", "other"]);
/** Whether exploring has tapped an element yet, or leaves it alone because tapping it could do harm. */
export const elementStateSchema = z.enum(["untried", "tried", "skipped-risky"]);

const DRIVE_PREFIX = /^[A-Za-z]:/;

const isProjectPath = (file: string) =>
  !file.startsWith("/") &&
  !DRIVE_PREFIX.test(file) &&
  !file.includes("\\") &&
  !file.split("/").includes("..");

/** Where in the app's code something lives; `file` is a forward-slash path relative to the project root. */
export const sourceSchema = z.strictObject({
  file: z.string().min(1).refine(isProjectPath, "A source file must be a relative path inside the project."),
  line: z.int().positive(),
});

/** Something on a screen that can be tried, so a later run carries on where this one left off. */
export const tappableSchema = z.strictObject({
  /** Its role and id or label, the same on every visit wherever it sits. */
  key: z.string().min(1),
  name: z.string().min(1),
  state: elementStateSchema,
  /** What trying it takes: a tap, or typing into it (a text field). */
  action: z.enum(["tap", "type"]).default("tap"),
});

export const screenStateSchema = z.strictObject({
  kind: stateKindSchema,
  /**
   * What sets this state apart from the screen's others, such as `list items` or `menu: Copy, Leave`; empty when
   * nothing does. Missing in version 1 maps, which kept one state per screen.
   */
  key: z.string().default(""),
  image: z.string().regex(IMAGE_PATH, "An image must be images/<sha-256>.webp."),
  seenAt: z.iso.datetime(),
  /** On an overlay, what it offers, kept apart from what the screen beneath offers. */
  tappables: z.array(tappableSchema).optional(),
});

/**
 * A UIKit view controller named as the app's code declares it: its class, or the SwiftUI view a hosting controller
 * hosts. A name not read stays as UIKit printed it, so it is never tied to the wrong code. An app's own generic class
 * names the type it's given first (`typeArgument`), which is the view it shows when the class hosts one.
 */
export const controllerNameSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("viewController"),
    name: z.string().min(1),
    module: z.string().min(1).optional(),
    typeArgument: z.string().min(1).optional(),
  }),
  z.strictObject({ kind: z.literal("swiftUIView"), name: z.string().min(1), module: z.string().min(1) }),
  z.strictObject({ kind: z.literal("unresolved"), rawName: z.string().min(1) }),
]);

/** The longest purpose a screen can be named with, in characters. */
export const MAX_PURPOSE_LENGTH = 40;

export const screenSchema = z.strictObject({
  /** Stays the same across runs, so links and history can refer to it. */
  id: z.string().min(1),
  /** The name it shows, such as its title; the code check matches it against the code's text. */
  name: z.string().min(1),
  /**
   * What it is for, in a few words, as the exploring agent named it, such as "Choose languages"; shown in place of
   * `name` (see `screenLabel`). Kept across runs.
   */
  purpose: z.string().min(1).max(MAX_PURPOSE_LENGTH).optional(),
  states: z.array(screenStateSchema).min(1),
  /** Missing in maps written before tappables were kept; read as none tried yet. */
  tappables: z.array(tappableSchema).default([]),
  /** Where the code view that draws it is declared, from the code check. */
  source: sourceSchema.optional(),
  /** That view's name in the code, such as `GameScreen`. */
  view: z.string().min(1).optional(),
  /** The view controller the running app showed it with, when it could be asked. */
  controller: controllerNameSchema.optional(),
});

export const linkSchema = z.strictObject({
  from: z.string().min(1),
  to: z.string().min(1),
  /** What the user does to follow the link, such as "Tap Settings". */
  trigger: z.string().min(1),
  kind: linkKindSchema,
  /** The line of code that opens `to` from `from`, when the code check found it. */
  source: sourceSchema.optional(),
  /** Set when the code opens `to` from `from` on more than one line and nothing tells which. */
  codeAmbiguous: z.literal(true).optional(),
  /** Whether following the link in the running app has shown it leads to `to`. */
  confirmed: z.boolean(),
});

/** How the code opens a screen; `fullScreen` covers everything, `replace` starts the navigation again from it. */
export const openingSchema = z.enum([
  "push",
  "sheet",
  "dialog",
  "fullScreen",
  "popover",
  "tab",
  "replace",
  "pane",
]);

/** A view of the app's code that opens the unreached screen, and how. */
const openerSchema = z.strictObject({
  view: z.string().min(1),
  opening: openingSchema,
  source: sourceSchema,
});

/** A screen the code declares that exploring hasn't reached yet. */
export const unreachedViewSchema = z.strictObject({
  view: z.string().min(1),
  source: sourceSchema,
  openedFrom: z.array(openerSchema),
});

/** What the code check found: how many screens the code declares, and the ones not reached yet. */
export const codeCoverageSchema = z.strictObject({
  views: z.int().nonnegative(),
  unreached: z.array(unreachedViewSchema),
});

/**
 * Version 2 added state keys, overlays and how each element is tried; version 3 the `auto` link kind; version 4 the
 * code check (screens' views and the code's unreached screens); version 5 each screen's view controller and purpose.
 * Older maps still read, but a version 1 map's screen ids came from an older fingerprint.
 */
export const MAP_VERSION = 5;
/** The first version whose screen ids today's fingerprint still gives. */
export const FIRST_CURRENT_IDS_VERSION = 2;

const mapShape = z.strictObject({
  version: z.literal([1, FIRST_CURRENT_IDS_VERSION, 3, 4, MAP_VERSION]),
  app: z.strictObject({ name: z.string().min(1), platform: platformSchema }),
  screens: z.array(screenSchema),
  links: z.array(linkSchema),
  code: codeCoverageSchema.optional(),
});

function mapProblems(map: z.infer<typeof mapShape>): string[] {
  const problems: string[] = [];
  const screenIds = new Set<string>();
  for (const screen of map.screens) {
    if (screenIds.has(screen.id)) problems.push(`Screen ${screen.id} appears twice.`);
    screenIds.add(screen.id);
    const keys = new Set(screen.tappables.map((tappable) => tappable.key));
    if (keys.size < screen.tappables.length) problems.push(`Screen ${screen.id} lists an element twice.`);
  }
  const linkKeys = new Set<string>();
  for (const link of map.links) {
    for (const end of [link.from, link.to]) {
      if (!screenIds.has(end)) problems.push(`A link refers to screen ${end}, which isn't in the map.`);
    }
    const key = JSON.stringify([link.from, link.to, link.trigger]);
    if (linkKeys.has(key))
      problems.push(`The link from ${link.from} to ${link.to} on "${link.trigger}" appears twice.`);
    linkKeys.add(key);
  }
  return problems;
}

/** Every link joins two screens in the map, and no screen id, element on a screen or link (from, to, trigger) repeats. */
export const mapSchema = mapShape.superRefine((map, context) => {
  for (const message of mapProblems(map)) context.addIssue({ code: "custom", message });
});

export type Platform = z.infer<typeof platformSchema>;
export type StateKind = z.infer<typeof stateKindSchema>;
export type LinkKind = z.infer<typeof linkKindSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type ScreenState = z.infer<typeof screenStateSchema>;
export type ElementState = z.infer<typeof elementStateSchema>;
export type Tappable = z.infer<typeof tappableSchema>;
export type ControllerName = z.infer<typeof controllerNameSchema>;
export type Screen = z.infer<typeof screenSchema>;
export type Link = z.infer<typeof linkSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type UnreachedView = z.infer<typeof unreachedViewSchema>;
export type CodeCoverage = z.infer<typeof codeCoverageSchema>;
export type ConstellationMap = z.infer<typeof mapSchema>;
