import { coverageText } from "@codual/constellation-core";
import { elements } from "./map-facts.js";
import type { MapModel } from "./map-model.js";
import { counted, joinDetails } from "./words.js";

const PRODUCT = "Codual Constellation";
const VIEWS = ["gallery", "map"] as const;
export type View = (typeof VIEWS)[number];
const VIEW_NAMES: Readonly<Record<View, string>> = { gallery: "Gallery", map: "Map" };

interface TopBarProps {
  model: MapModel | undefined;
  view: View;
  onViewChange: (view: View) => void;
}

/** The app's name and how much of it is mapped, the switch between the two views, and how to move the map. */
export function TopBar({ model, view, onViewChange }: TopBarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-border px-4">
      <h1 className="text-sm font-semibold">{model?.map.app.name ?? PRODUCT}</h1>
      {model && (
        <>
          <p className="font-mono text-xs text-muted-foreground">{sizeOf(model)}</p>
          {model.map.code && model.map.code.views > 0 && (
            <p className="text-xs text-muted-foreground">{coverageText(model.map.code)}</p>
          )}
          <fieldset className="ml-2 flex rounded-lg border border-border p-0.5">
            <legend className="sr-only">View</legend>
            {VIEWS.map((each) => (
              <button
                key={each}
                type="button"
                aria-pressed={each === view}
                onClick={() => onViewChange(each)}
                className={`rounded-md px-2.5 py-0.5 text-xs ${
                  each === view ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {VIEW_NAMES[each]}
              </button>
            ))}
          </fieldset>
        </>
      )}
      {model && view === "map" && (
        <p className="ml-auto text-xs text-muted-foreground">Drag to pan · ⌘ or Ctrl + scroll to zoom</p>
      )}
    </header>
  );
}

function sizeOf({ map, total }: MapModel): string {
  const elementCount = map.screens.reduce((sum, screen) => sum + elements(screen).length, 0);
  return joinDetails([
    counted(map.screens.length, "screen"),
    counted(total, "path"),
    counted(elementCount, "element"),
  ]);
}
