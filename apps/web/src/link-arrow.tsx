import { BaseEdge, type EdgeProps } from "@xyflow/react";
import { halfway, roundedPath } from "./edge-path.js";
import type { PlacedEdge } from "./layout.js";

const LABEL_PADDING: [number, number] = [6, 3];

/** An arrow along the route the layout found; its triggers show on hover and when it's on the chosen path. */
export function LinkArrow({ id, data, markerEnd }: EdgeProps<PlacedEdge>) {
  const middle = halfway(data.points);
  return (
    <BaseEdge
      id={id}
      path={roundedPath(data.points)}
      {...(markerEnd && { markerEnd })}
      label={data.label}
      labelX={middle.x}
      labelY={middle.y}
      labelBgPadding={LABEL_PADDING}
      labelBgBorderRadius={6}
    />
  );
}
