import { LOOKS_NEXT_TIME, missingText, type Screen, screenLabel } from "@codual/constellation-core";
import { type ReactNode, useEffect } from "react";
import { CappedNote } from "./capped-note.js";
import { coverState, exploredAt, screenDetail } from "./map-facts.js";
import type { MapModel } from "./map-model.js";
import { NotReached } from "./not-reached.js";
import { PathCard } from "./path-card.js";
import { Phone } from "./phone.js";
import { screenAnchor, screenHref } from "./use-screen-anchor.js";
import { counted } from "./words.js";

/** How many of the missing screens' areas the closed line names; opening it lists every screen. */
const SHOWN_AREAS = 5;

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

interface GalleryProps {
  model: MapModel;
  selectedId: string | undefined;
  onShowPath: (pathId: string) => void;
}

/** Every screen as a large picture, nearest the start first, then the main paths through the app. */
export function Gallery({ model, selectedId, onShowPath }: GalleryProps) {
  const { map, areas, paths, total } = model;
  const explored = exploredAt(map);

  // A screen opened by its link, or from the panel, scrolls into view; the page loads after the browser's own jump.
  useEffect(() => {
    if (selectedId !== undefined)
      document.getElementById(screenAnchor(selectedId))?.scrollIntoView({ block: "center" });
  }, [selectedId]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1320px] space-y-16 px-8 py-10">
        <section aria-labelledby="screens-title">
          <SectionTitle id="screens-title" title="Screens">
            {counted(map.screens.length, "screen")} found in {map.app.name}
            {explored && ` · explored ${WHEN.format(explored)}`}
          </SectionTitle>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(184px,1fr))] gap-x-6 gap-y-10">
            {model.order.map((screen) => (
              <li key={screen.id} id={screenAnchor(screen.id)} className="scroll-m-6">
                <ScreenTile
                  screen={screen}
                  area={areas.get(screen.id)}
                  isSelected={screen.id === selectedId}
                />
              </li>
            ))}
          </ul>
        </section>
        {map.code && map.code.unreached.length > 0 && (
          <section aria-label="Not on the map yet">
            <details className="rounded-lg border border-dashed border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                {missingText(map.code, SHOWN_AREAS)} {LOOKS_NEXT_TIME}
              </summary>
              <div className="mt-4">
                <NotReached views={map.code.unreached} />
                <p className="mt-3 text-xs text-muted-foreground">Counts SwiftUI screens so far.</p>
              </div>
            </details>
          </section>
        )}
        <section aria-labelledby="paths-title">
          <SectionTitle id="paths-title" title="Paths">
            Ways from the start screen to where each part of the app ends, shortest first.
          </SectionTitle>
          {paths.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No paths yet: nothing leads on from the start screen.
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-4">
              {paths.map((path) => (
                <PathCard key={path.id} path={path} areas={areas} onShow={() => onShowPath(path.id)} />
              ))}
            </div>
          )}
          <CappedNote shown={paths} total={total} />
        </section>
      </div>
    </div>
  );
}

function SectionTitle({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="mb-6">
      <h2 id={id} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

interface ScreenTileProps {
  screen: Screen;
  area: string | undefined;
  isSelected: boolean;
}

function ScreenTile({ screen, area, isSelected }: ScreenTileProps) {
  const more = screen.states.length - 1;
  const details = screenDetail(screen, area);
  return (
    <a href={screenHref(screen.id)} aria-current={isSelected ? "true" : undefined} className="group block">
      <Phone image={coverState(screen).image} alt="" isSelected={isSelected} />
      <span className="mt-3 flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium group-hover:underline">{screenLabel(screen)}</span>
        {more > 0 && (
          <span className="shrink-0 text-[11px] text-muted-foreground">+{counted(more, "state")}</span>
        )}
      </span>
      <span className="block text-xs text-muted-foreground">{details}</span>
    </a>
  );
}
