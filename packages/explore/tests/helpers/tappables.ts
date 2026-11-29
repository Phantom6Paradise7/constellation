import type { Tappable } from "@codual/constellation-core";

/** A tappable named by its key, tried by a tap unless told otherwise. */
export const tappable = (
  key: string,
  state: Tappable["state"] = "untried",
  action: Tappable["action"] = "tap",
): Tappable => ({ key, name: key, state, action });
