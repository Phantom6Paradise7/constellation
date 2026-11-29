import type { XYPosition } from "@xyflow/react";

const CORNER_RADIUS = 8;

/** An SVG path through the points, with each corner rounded. */
export function roundedPath(points: readonly XYPosition[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return "";
  const segments = [`M ${first.x} ${first.y}`];
  let before = first;
  rest.forEach((corner, index) => {
    const after = rest[index + 1];
    if (after === undefined) {
      segments.push(`L ${corner.x} ${corner.y}`);
      return;
    }
    const radius = Math.min(CORNER_RADIUS, distance(before, corner) / 2, distance(corner, after) / 2);
    const into = toward(corner, before, radius);
    const out = toward(corner, after, radius);
    segments.push(`L ${into.x} ${into.y}`, `Q ${corner.x} ${corner.y} ${out.x} ${out.y}`);
    before = corner;
  });
  return segments.join(" ");
}

/** The point halfway along the line through the points. */
export function halfway(points: readonly XYPosition[]): XYPosition {
  const segments = points.slice(1).map((end, index) => ({ start: points[index] ?? end, end }));
  let remaining = segments.reduce((total, { start, end }) => total + distance(start, end), 0) / 2;
  for (const { start, end } of segments) {
    const length = distance(start, end);
    if (remaining <= length) return toward(start, end, remaining);
    remaining -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

const distance = (a: XYPosition, b: XYPosition) => Math.hypot(b.x - a.x, b.y - a.y);

function toward(from: XYPosition, to: XYPosition, length: number): XYPosition {
  const total = distance(from, to);
  if (total === 0) return from;
  return { x: from.x + ((to.x - from.x) * length) / total, y: from.y + ((to.y - from.y) * length) / total };
}
