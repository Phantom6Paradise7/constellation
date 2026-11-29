import type { MapPath } from "./paths.js";

/** Says how many paths aren't listed, when there are more than the page shows. */
export function CappedNote({ shown, total }: { shown: readonly MapPath[]; total: number }) {
  if (total <= shown.length) return null;
  return (
    <p className="px-2 pt-3 text-xs text-muted-foreground">
      Showing {shown.length} of {total} paths, the shortest first.
    </p>
  );
}
