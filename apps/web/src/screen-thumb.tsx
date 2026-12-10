import { screenLabel } from "@codual/constellation-core";
import { Handle, type NodeProps, Position } from "@xyflow/react";
import type { ScreenNode } from "./graph.js";
import { coverState } from "./map-facts.js";
import { Phone } from "./phone.js";

/** A screen on the map: a small picture of its main state with its name. */
export function ScreenThumb({ data, selected }: NodeProps<ScreenNode>) {
  return (
    <div className="flex flex-col items-center">
      <Handle type="target" position={Position.Top} isConnectable={false} className="invisible" />
      <Phone image={coverState(data.screen).image} alt="" isSelected={selected} />
      <p className="mt-1.5 line-clamp-2 w-full text-center text-[10px] leading-3 font-medium">
        {screenLabel(data.screen)}
      </p>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="invisible" />
    </div>
  );
}
