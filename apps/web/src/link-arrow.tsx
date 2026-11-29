import type { LinkInCode } from "@codual/constellation-core";
import { BaseEdge, type EdgeProps } from "@xyflow/react";
import { halfway, roundedPath } from "./edge-path.js";
import type { PlacedEdge } from "./layout.js";

const LABEL_PADDING: [number, number] = [6, 3];
/** Solid for an arrow the code opens, dashed for one it doesn't, dotted for one it can't say about. */
const ARROW_CLASSES: Readonly<Record<LinkInCode, string>> = {
  found: "",
  "not found": "is-not-in-code",
  "not checkable": "is-not-checkable",
};

/**
 * An arrow along the route the layout found, drawn by what the code check says of it; its triggers show on hover and
 * when it's on the chosen path.
 */
export function LinkArrow({ id, data, markerEnd }: EdgeProps<PlacedEdge>) {
  const middle = halfway(data.points);
  return (
    <BaseEdge
      id={id}
      path={roundedPath(data.points)}
      {...(data.inCode !== undefined && { className: ARROW_CLASSES[data.inCode] })}
      {...(markerEnd && { markerEnd })}
      label={data.label}
      labelX={middle.x}
      labelY={middle.y}
      labelBgPadding={LABEL_PADDING}
      labelBgBorderRadius={6}
    />
  );
}
