import {
  type Link,
  linkInCode,
  type Screen,
  type ScreenState,
  screenLabel,
  viewTitle,
} from "@codual/constellation-core";
import { type ReactNode, useEffect, useId, useRef } from "react";
import {
  codeLine,
  LINK_IN_CODE_WORDS,
  labelOf,
  linksInto,
  linksOutOf,
  overlays,
  screenDetail,
  screenStates,
  type UntriedElement,
  untriedElements,
} from "./map-facts.js";
import { firstShown, type MapModel } from "./map-model.js";
import { pathTitle } from "./paths.js";
import { Phone } from "./phone.js";

interface ScreenPanelProps {
  model: MapModel;
  screen: Screen;
  onSelect: (screenId: string) => void;
  onClose: () => void;
}

/** Everything the map knows about one screen. Escape closes it. */
export function ScreenPanel({ model, screen, onSelect, onClose }: ScreenPanelProps) {
  const { map, byId, areas, paths } = model;
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const screenOverlays = overlays(screen);
  const untried = untriedElements(screen);
  const onPaths = paths.filter((path) => path.screens.includes(screen));
  const opensHere = screen === firstShown(model);
  const isChecked = map.code !== undefined;

  // Mounted once per screen (the page keys it by screen), so focus moves here each time a screen opens, and back to
  // what opened it (a screen on the map or in the gallery) when it closes.
  useEffect(() => {
    const opener = document.activeElement;
    heading.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <section
      aria-labelledby={headingId}
      className="fixed top-12 right-0 bottom-0 z-10 flex w-[420px] flex-col border-l border-border bg-background"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className="truncate text-base font-semibold outline-none"
          >
            {screenLabel(screen)}
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
            {screenDetail(screen, areas.get(screen.id))}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-1.5 rounded-md px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          ✕
        </button>
      </header>
      <div className="flex-1 space-y-7 overflow-y-auto px-5 py-5">
        <Part title="States">
          <Pictures screen={screen} states={screenStates(screen)} />
        </Part>
        {screenOverlays.length > 0 && (
          <Part title="Overlays">
            <Pictures screen={screen} states={screenOverlays} />
          </Part>
        )}
        <Part title="Comes from">
          {opensHere && <p className="mb-1.5 text-sm text-muted-foreground">The app opens here.</p>}
          <LinkList
            links={linksInto(map, screen.id)}
            other={(link) => link.from}
            byId={byId}
            isChecked={isChecked}
            onSelect={onSelect}
            none={opensHere ? undefined : "No link found to here yet."}
          />
        </Part>
        <Part title="Leads to">
          <LinkList
            links={linksOutOf(map, screen.id)}
            other={(link) => link.to}
            byId={byId}
            isChecked={isChecked}
            onSelect={onSelect}
            none="No link found from here yet."
          />
        </Part>
        {onPaths.length > 0 && (
          <Part title="On paths">
            <ul className="space-y-1 text-sm">
              {onPaths.map((path) => (
                <li key={path.id}>
                  <span className="mr-2 font-mono text-[11px] text-muted-foreground">path{path.number}</span>
                  {pathTitle(path)}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {untried.length > 0 && (
          <Part title="Not tried">
            <UntriedList elements={untried} />
          </Part>
        )}
        <Part title="Code">
          <ScreenCode screen={screen} isChecked={isChecked} />
        </Part>
      </div>
    </section>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2.5 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

const stateName = (screen: Screen, state: ScreenState) =>
  `${screenLabel(screen)}, ${state.kind}${state.key === "" ? "" : `: ${state.key}`}`;

function Pictures({ screen, states }: { screen: Screen; states: readonly ScreenState[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4">
      {states.map((state) => (
        <li key={`${state.kind} ${state.key} ${state.image}`}>
          <figure>
            <Phone image={state.image} alt={stateName(screen, state)} isEager />
            <figcaption className="mt-2 text-xs">
              <span className="font-medium">{state.kind}</span>
              {state.key !== "" && <span className="block truncate text-muted-foreground">{state.key}</span>}
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}

function ScreenCode({ screen, isChecked }: { screen: Screen; isChecked: boolean }) {
  if (screen.source === undefined || screen.view === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        {isChecked
          ? "Not sure which view in the code draws this screen."
          : "Not checked against the code yet."}
      </p>
    );
  }
  return (
    <p className="text-sm" title={`${screen.source.file}:${screen.source.line}`}>
      In code: <span className="font-mono text-xs">{codeLine(screen.source)}</span>
      <span className="block text-xs text-muted-foreground">
        {viewTitle(screen.view)} · <span className="font-mono">{screen.view}</span>
      </span>
    </p>
  );
}

/** Where the code opens the link, or why it couldn't say, once the map has been checked against the code. */
function LinkCode({ link, byId }: { link: Link; byId: MapModel["byId"] }) {
  const inCode = linkInCode(link, byId);
  return (
    <span className="block font-mono text-[11px] text-muted-foreground">
      {link.source ? `In code: ${codeLine(link.source)}` : upperFirst(LINK_IN_CODE_WORDS[inCode])}
    </span>
  );
}

const upperFirst = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

interface LinkListProps {
  links: readonly Link[];
  /** The screen at the link's other end. */
  other: (link: Link) => string;
  byId: MapModel["byId"];
  isChecked: boolean;
  onSelect: (screenId: string) => void;
  /** What to say when there are no links; nothing when undefined. */
  none: string | undefined;
}

function LinkList({ links, other, byId, isChecked, onSelect, none }: LinkListProps) {
  if (links.length === 0) return none && <p className="text-sm text-muted-foreground">{none}</p>;
  return (
    <ul className="-mx-2">
      {links.map((link) => (
        <li key={`${link.from} ${link.to} ${link.trigger}`}>
          <button
            type="button"
            onClick={() => onSelect(other(link))}
            className="w-full rounded-md px-2 py-1.5 text-left hover:bg-accent"
          >
            <span className="block text-sm font-medium">{labelOf(byId.get(other(link))) ?? other(link)}</span>
            <span className="block text-xs text-muted-foreground">{link.trigger}</span>
            {isChecked && <LinkCode link={link} byId={byId} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function UntriedList({ elements }: { elements: readonly UntriedElement[] }) {
  return (
    <ul className="space-y-1.5">
      {elements.map(({ id, name, reason }) => (
        <li key={id} className="text-sm">
          <span className="font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground">{reason}</span>
        </li>
      ))}
    </ul>
  );
}
