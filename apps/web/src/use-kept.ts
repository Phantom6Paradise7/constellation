import { useState } from "react";

/**
 * The value from the last render with the same key, so a new object that means the same thing (the same shape of
 * map, the same path) isn't taken as a change by the effects that depend on it.
 */
export function useKept<T>(value: T, key: string): T {
  const [kept, setKept] = useState({ key, value });
  if (kept.key !== key) setKept({ key, value });
  return kept.key === key ? kept.value : value;
}
