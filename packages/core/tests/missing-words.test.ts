import { describe, expect, it } from "vitest";
import { missingAreas, missingText, type UnreachedView } from "../src/index.js";

const at = (file: string, view = path(file)): UnreachedView => ({
  view,
  source: { file, line: 1 },
  openedFrom: [],
});
const path = (file: string) => file.split("/").at(-1)?.replace(".swift", "") ?? file;

const WIKIPEDIA: UnreachedView[] = [
  at("WMFComponents/Sources/WMFComponents/Components/Activity Tab/WMFActivityTabView.swift"),
  at("WMFComponents/Sources/WMFComponents/Components/Activity Tab/WMFActivityTabCustomizeView.swift"),
  at("WMFComponents/Sources/WMFComponents/Components/Donate Form/WMFDonateView.swift"),
  at("WMFComponents/Sources/WMFComponents/Components/Watchlist/WMFWatchlistView.swift"),
  at("Wikipedia/Code/VanishAccountWarningView.swift"),
];

describe("missingAreas", () => {
  it("is the folder each screen is in, or the screen itself when its folder says nothing", () => {
    expect(missingAreas(WIKIPEDIA)).toEqual([
      "Activity tab",
      "Donate form",
      "Watchlist",
      "Vanish account warning",
    ]);
  });

  it("reads a folder's name in sentence case, keeping acronyms", () => {
    expect(
      missingAreas([at("Notes/account Settings/ProfileView.swift"), at("Notes/URL Tools/LinkView.swift")]),
    ).toEqual(["Account settings", "URL tools"]);
  });

  it("doesn't take the app's top folder for an area", () => {
    expect(missingAreas([at("Notes/AboutScreen.swift"), at("Notes/HistoryView.swift")])).toEqual([
      "About screen",
      "History",
    ]);
  });
});

describe("missingText", () => {
  it("says how many screens are missing, naming the first few areas they're in", () => {
    expect(missingText({ views: 9, unreached: WIKIPEDIA }, 3)).toBe(
      "Missing 5 screens: Activity tab, Donate form, Watchlist and 1 more.",
    );
  });

  it("names the screens themselves when each is its own area", () => {
    expect(missingText({ views: 3, unreached: [at("Notes/AboutScreen.swift")] }, 5)).toBe(
      "Missing 1 screen: About screen.",
    );
  });
});
