import { screenLabel } from "@codual/constellation-core";
import { useId } from "react";
import { coverState } from "./map-facts.js";
import type { MapModel } from "./map-model.js";
import { type MapPath, pathDetail, pathSummary, pathTitle } from "./paths.js";
import { Phone } from "./phone.js";
import { screenHref } from "./use-screen-anchor.js";
import { counted, joinDetails } from "./words.js";

const MAX_PICTURES = 3;
const MAX_STEPS = 5;

interface PathCardProps {
  path: MapPath;
  areas: MapModel["areas"];
  onShow: () => void;
}

/** One path: what it passes through, its first screens, and each step with what leads on to the next. */
export function PathCard({ path, areas, onShow }: PathCardProps) {
  const titleId = useId();
  const hidden = path.screens.length - MAX_STEPS;
  return (
    <article aria-labelledby={titleId} className="flex flex-col rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
        <span className="rounded border border-border px-1.5 py-0.5">path</span>
        <span>{joinDetails([path.number, pathDetail(path)])}</span>
      </div>
      <h3 id={titleId} className="mt-3 text-base leading-snug font-medium">
        {pathTitle(path)}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{pathSummary(path)}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-muted p-3">
        {path.screens.slice(0, MAX_PICTURES).map((screen) => (
          <Phone key={screen.id} image={coverState(screen).image} alt={screenLabel(screen)} />
        ))}
      </div>
      <ol className="mt-4 divide-y divide-border">
        {path.screens.slice(0, MAX_STEPS).map((screen, index) => (
          <li key={screen.id} className="flex gap-3 py-2 text-sm">
            <span className="w-5 shrink-0 font-mono text-xs leading-5 text-muted-foreground">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0 flex-1">
              <a href={screenHref(screen.id)} className="hover:underline">
                {screenLabel(screen)}
              </a>
              {path.links[index] && (
                <span className="block text-xs text-muted-foreground">{path.links[index].trigger}</span>
              )}
            </div>
            <span className="shrink-0 text-xs leading-5 text-muted-foreground">{areas.get(screen.id)}</span>
          </li>
        ))}
      </ol>
      <footer className="mt-auto flex items-center justify-between pt-4 text-sm">
        <span className="text-muted-foreground">
          {hidden > 0 ? `+${counted(hidden, "more screen")}` : "Full path shown"}
        </span>
        <button type="button" onClick={onShow} className="font-medium hover:underline">
          Show on map →
        </button>
      </footer>
    </article>
  );
}
