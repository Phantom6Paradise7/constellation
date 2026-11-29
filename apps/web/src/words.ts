/** A count with its noun, such as "1 screen" or "6 screens". */
export const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Names as a sentence's list: "A", "A and B", "A, B and C". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Details as one line, "A · B · C", leaving out the ones there aren't. */
export const joinDetails = (details: readonly (string | undefined)[]) => details.filter(Boolean).join(" · ");
