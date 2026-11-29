import { CappedNote } from "./capped-note.js";
import { edgeId } from "./graph.js";
import { type Highlight, MapCanvas } from "./map-canvas.js";
import type { MapModel } from "./map-model.js";
import { type MapPath, pathDetail, pathTitle } from "./paths.js";
import { useKept } from "./use-kept.js";
import { counted, joinDetails } from "./words.js";

interface MapViewProps {
  model: MapModel;
  pathId: string | undefined;
  onPathChange: (pathId: string | undefined) => void;
  selectedId: string | undefined;
  onSelect: (screenId: string | undefined) => void;
}

/** The whole map as a tree, with the paths beside it; choosing a path picks it out on the map. */
export function MapView({ model, pathId, onPathChange, selectedId, onSelect }: MapViewProps) {
  const path = model.paths.find((each) => each.id === pathId);
  // The same while the path is, so a live update doesn't fit the view to it again.
  const highlight = useKept(
    path && pathHighlight(path, model.launch),
    `${path?.id}|${model.launch?.screen.id}`,
  );
  return (
    <>
      <nav aria-label="Paths" className="w-72 shrink-0 overflow-y-auto border-r border-border p-3">
        <p className="px-2 pt-1 pb-3 text-xs text-muted-foreground">Paths · {model.total}</p>
        <ul className="space-y-1">
          <li>
            <PathChoice
              isChosen={path === undefined}
              onChoose={() => onPathChange(undefined)}
              title="Whole map"
              detail={counted(model.map.screens.length, "screen")}
            />
          </li>
          {model.paths.map((each) => (
            <li key={each.id}>
              <PathChoice
                isChosen={each === path}
                onChoose={() => onPathChange(each.id)}
                title={pathTitle(each)}
                detail={joinDetails(["path", pathDetail(each)])}
              />
            </li>
          ))}
        </ul>
        <CappedNote shown={model.paths} total={model.total} />
      </nav>
      <div className="relative flex min-w-0 flex-1">
        <MapCanvas model={model} highlight={highlight} selectedId={selectedId} onSelect={onSelect} />
      </div>
    </>
  );
}

interface PathChoiceProps {
  isChosen: boolean;
  onChoose: () => void;
  title: string;
  detail: string;
}

function PathChoice({ isChosen, onChoose, title, detail }: PathChoiceProps) {
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onChoose}
      className={`w-full rounded-lg border px-3 py-2.5 text-left ${
        isChosen ? "border-border bg-accent" : "border-transparent hover:bg-accent/60"
      }`}
    >
      <span className="block text-sm leading-snug">{title}</span>
      <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">{detail}</span>
    </button>
  );
}

/** A path's screens and arrows, led into by the launch screen when there is one, as on the map they start there. */
function pathHighlight(path: MapPath, launch: MapModel["launch"]): Highlight {
  const screens = path.screens.map((screen) => screen.id);
  const links = launch === undefined ? path.links : [launch.link, ...path.links];
  return {
    screens: new Set(launch === undefined ? screens : [launch.screen.id, ...screens]),
    edges: new Set(links.map(edgeId)),
  };
}
