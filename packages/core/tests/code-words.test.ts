import { describe, expect, it } from "vitest";
import { coverageText, viewTitles } from "../src/index.js";

const unreached = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    view: `View${index}`,
    source: { file: `View${index}.swift`, line: 1 },
    openedFrom: [],
  }));

describe("viewTitles", () => {
  it("drops a prefix in capitals most of the names share, the app's own", () => {
    expect(
      viewTitles(["WMFHistoryView", "WMFDonateView", "WMFWatchlistView", "VanishAccountWarningView"]),
    ).toEqual(["History", "Donate", "Watchlist", "Vanish account warning"]);
  });

  it("drops it from two names that share it, but not when two prefixes are as common", () => {
    expect(viewTitles(["WMFHistoryView", "WMFDonateView"])).toEqual(["History", "Donate"]);
    expect(viewTitles(["WMFHistoryView", "WMFDonateView", "URLPreviewView", "URLListView"])).toEqual([
      "WMF history",
      "WMF donate",
      "URL preview",
      "URL list",
    ]);
  });

  it("keeps a prefix only a few names carry, such as an acronym", () => {
    expect(viewTitles(["URLPreviewScreen", "SettingsView", "HistoryView"])).toEqual([
      "URL preview screen",
      "Settings",
      "History",
    ]);
  });
});

describe("coverageText", () => {
  it("says how many of the code's SwiftUI screens the map is missing, or that it has all", () => {
    expect(coverageText({ views: 5, unreached: unreached(2) })).toBe("Missing 2 screens");
    expect(coverageText({ views: 5, unreached: unreached(1) })).toBe("Missing 1 screen");
    expect(coverageText({ views: 5, unreached: [] })).toBe("Every SwiftUI screen in your code is on the map");
  });
});
