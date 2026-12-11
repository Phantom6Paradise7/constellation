import { type UnreachedView, viewTitles } from "@codual/constellation-core";
import { codeLine, openingText } from "./map-facts.js";

/** The screens the code declares that exploring hasn't reached, each with where it is and how the code opens it, if known. */
export function NotReached({ views }: { views: readonly UnreachedView[] }) {
  const titles = viewTitles(views.map((view) => view.view));
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
      {views.map((view, index) => (
        <li
          key={`${view.source.file}:${view.source.line}`}
          className="rounded-lg border border-dashed border-border p-4"
        >
          <p className="text-sm font-medium">{titles[index]}</p>
          <p
            className="mt-0.5 font-mono text-[11px] text-muted-foreground"
            title={`${view.source.file}:${view.source.line}`}
          >
            {view.view} · {codeLine(view.source)}
          </p>
          <ul className="mt-3 space-y-1 text-xs text-muted-foreground empty:hidden">
            {view.openedFrom.map((opener) => (
              <li key={`${opener.source.file}:${opener.source.line}`}>
                {openingText(opener)} · <span className="font-mono">{codeLine(opener.source)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
