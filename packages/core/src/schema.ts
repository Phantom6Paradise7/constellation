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

export const screenSchema = z.strictObject({
  /** Stays the same across runs, so links and history can refer to it. */
  id: z.string().min(1),
  name: z.string().min(1),
  states: z.array(screenStateSchema).min(1),
  /** Missing in maps written before tappables were kept; read as none tried yet. */
  tappables: z.array(tappableSchema).default([]),
  source: sourceSchema.optional(),
});

export const linkSchema = z.strictObject({
  from: z.string().min(1),
  to: z.string().min(1),
  /** What the user does to follow the link, such as "Tap Settings". */
  trigger: z.string().min(1),
  kind: linkKindSchema,
  source: sourceSchema.optional(),
  /** Whether following the link in the running app has shown it leads to `to`. */
  confirmed: z.boolean(),
});

/**
 * Version 2 added state keys, overlays and how each element is tried; version 3 the `auto` link kind. Older maps still
 * read, but a version 1 map's screen ids came from an older fingerprint.
 */
export const MAP_VERSION = 3;
/** The first version whose screen ids today's fingerprint still gives. */
export const FIRST_CURRENT_IDS_VERSION = 2;

const mapShape = z.strictObject({
  version: z.literal([1, FIRST_CURRENT_IDS_VERSION, MAP_VERSION]),
  app: z.strictObject({ name: z.string().min(1), platform: platformSchema }),
  screens: z.array(screenSchema),
  links: z.array(linkSchema),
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
export type Screen = z.infer<typeof screenSchema>;
export type Link = z.infer<typeof linkSchema>;
export type ConstellationMap = z.infer<typeof mapSchema>;
