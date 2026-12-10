import {
  type ConstellationMap,
  compareText,
  groupBy,
  type Link,
  opensAView,
  type Screen,
} from "@codual/constellation-core";
import type { CodeApp, CodeLink, CodeView } from "./code-app.js";
import { hasText, normalized } from "./texts.js";
import { matchByController } from "./uikit/controller-match.js";

/** What a screen shows that its view's code may write: its title, and its elements' ids and labels. */
export type SignalKind = "title" | "id" | "label";

interface Signal {
  kind: SignalKind;
  /** Whether a view's code bears this out. */
  isIn: (view: CodeView) => boolean;
}

/** A title or an id says more about which view it is than a label, which many views can share. */
const WEIGHTS: Readonly<Record<SignalKind, number>> = { title: 2, id: 2, label: 1 };
/** A match is sure when the view bears out at least this share of the screen's signals… */
const MIN_SHARE = 0.5;
/** …and this much more than the next best view does… */
const MIN_LEAD = 0.2;
/** …and either this much weight of them, so a lone title can't decide it, or an id, which only its view gives. */
const MIN_EVIDENCE = 3;
const TAP = "Tap ";

/** How a screen's view was found: by the view controller the app showed it with, or by the texts it shows. */
export type MatchedBy = "viewController" | "texts";

/**
 * The view bearing out most of a screen's signals, with the share of them (by weight) it bears out; `unsure` when it
 * doesn't bear out enough, another view comes too close, or there's too little to go on; `none` when no view bears
 * out any. A view found by the screen's view controller is sure.
 */
export type ScreenMatch =
  | { kind: "sure" | "unsure"; by: MatchedBy; screen: Screen; view: CodeView; confidence: number }
  | { kind: "none"; screen: Screen };

/** The view that draws each screen, by its view controller when that tells, else by what the screen shows. */
export function matchScreens(map: ConstellationMap, code: CodeApp): ScreenMatch[] {
  return map.screens.map(
    (screen) => matchByController(screen, code) ?? bestView(screen, shownSignals(screen), code.views),
  );
}

/**
 * The code line that opens each link's `to` from its `from`, when both screens are sure of their views: the only line
 * with the tapped label on it, else the only line, unless several links from the screen lead to that view, when
 * only the label tells them apart. `ambiguous` when the code opens it there but nothing tells which line.
 */
export function matchLinks(
  links: readonly Link[],
  matches: readonly ScreenMatch[],
  code: CodeApp,
): Map<Link, CodeLink | "ambiguous"> {
  const views = sureViews(matches);
  const openings = groupBy([...code.links].sort(compareOpenings), (link) => pairKey(link.from, link.to));
  const between = (link: Link) => {
    const from = views.get(link.from);
    const to = views.get(link.to);
    return from === undefined || to === undefined || from === to ? undefined : pairKey(from.id, to.id);
  };
  const linksPerPair = groupBy(links.filter(opensAView), (link) => `${link.from} ${between(link)}`);
  const found = new Map<Link, CodeLink | "ambiguous">();
  for (const siblings of linksPerPair.values()) {
    for (const link of siblings) {
      const pair = between(link);
      const candidates = pair === undefined ? [] : (openings.get(pair) ?? []);
      const label = tappedLabel(link);
      if (candidates.length === 0) continue;
      const labeled = candidates.filter((each) => label !== undefined && hasText(each.texts, label));
      const only = siblings.length === 1 && candidates.length === 1 ? candidates : [];
      const [opening, ...others] = labeled.length > 0 ? labeled : only;
      found.set(link, opening === undefined || others.length > 0 ? "ambiguous" : opening);
    }
  }
  return found;
}

function bestView(screen: Screen, signals: readonly Signal[], views: readonly CodeView[]): ScreenMatch {
  const total = weightOf(signals);
  const scored = views
    .map((view) => ({ view, borne: signals.filter((signal) => signal.isIn(view)) }))
    .sort((a, b) => weightOf(b.borne) - weightOf(a.borne) || compareText(a.view.id, b.view.id));
  const [best, next] = scored;
  if (best === undefined || best.borne.length === 0) return { kind: "none", screen };
  const confidence = weightOf(best.borne) / total;
  const lead = confidence - weightOf(next?.borne ?? []) / total;
  const isEnough = weightOf(best.borne) >= MIN_EVIDENCE || best.borne.some((signal) => signal.kind === "id");
  const isSure = confidence >= MIN_SHARE && lead >= MIN_LEAD && isEnough;
  return { kind: isSure ? "sure" : "unsure", by: "texts", screen, view: best.view, confidence };
}

const weightOf = (signals: readonly Signal[]) =>
  signals.reduce((sum, signal) => sum + WEIGHTS[signal.kind], 0);

/** The screen's title and its elements' ids and labels, each once. */
function shownSignals(screen: Screen): Signal[] {
  const signals = new Map<string, Signal>();
  const add = (kind: SignalKind, text: string) => {
    if (normalized(text) !== "")
      signals.set(`${kind} ${normalized(text)}`, { kind, isIn: (view) => hasText(view.texts, text) });
  };
  add("title", screen.name);
  const tappables = [...screen.tappables, ...screen.states.flatMap((state) => state.tappables ?? [])];
  for (const { key, name } of tappables) {
    const id = key.slice(key.indexOf(":") + 1);
    if (normalized(id) !== normalized(name)) add("id", id);
    add("label", name);
  }
  return [...signals.values()];
}

/** What was tapped to follow the link, such as "Archive" for "Tap Archive". */
const tappedLabel = (link: Link) =>
  link.trigger.startsWith(TAP) ? link.trigger.slice(TAP.length) : undefined;

/** Each screen's view, by screen id, where the match is sure. */
const sureViews = (matches: readonly ScreenMatch[]) =>
  new Map(matches.flatMap((match) => (match.kind === "sure" ? [[match.screen.id, match.view]] : [])));

const pairKey = (from: string, to: string) => JSON.stringify([from, to]);

const compareOpenings = (a: CodeLink, b: CodeLink) =>
  compareText(a.source.file, b.source.file) || a.source.line - b.source.line || compareText(a.to, b.to);
