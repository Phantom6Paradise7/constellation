import type { ScreenElement } from "@codual/constellation-runner";

export interface ElementOptions {
  id?: string;
  frame?: ScreenElement["frame"];
  children?: readonly ScreenElement[];
}

/** An element on screen; it sits at the top left, 10 points square, unless given a frame. */
export const element = (
  role: string,
  label?: string,
  { id, frame = [0, 0, 10, 10], children = [] }: ElementOptions = {},
): ScreenElement => ({
  role,
  ...(label === undefined ? {} : { label }),
  ...(id === undefined ? {} : { id }),
  frame,
  children,
});
