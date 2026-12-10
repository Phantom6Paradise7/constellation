import type { Screen } from "./schema.js";

/** What to call a screen for people: what it is for, once the exploring agent named it, else the name it shows. */
export const screenLabel = (screen: Pick<Screen, "name" | "purpose">): string =>
  screen.purpose ?? screen.name;
