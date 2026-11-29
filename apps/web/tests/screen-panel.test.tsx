import type { ConstellationMap } from "@codual/constellation-core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mapModel } from "../src/map-model.js";
import { ScreenPanel } from "../src/screen-panel.js";
import { checkedMap, sampleMap } from "./helpers/maps.js";

function renderPanel(screenId: string, map: ConstellationMap = sampleMap()) {
  const shown = map.screens.find((each) => each.id === screenId)!;
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<ScreenPanel model={mapModel(map)} screen={shown} onSelect={onSelect} onClose={onClose} />);
  return { onSelect, onClose, panel: screen.getByRole("region", { name: shown.name }) };
}

const listUnder = (panel: HTMLElement, title: string) =>
  within(panel).getByRole("heading", { name: title }).nextElementSibling as HTMLElement;

describe("ScreenPanel", () => {
  it("is a region named for the screen, and takes focus when it opens", () => {
    const { panel } = renderPanel("settings");
    expect(within(panel).getByRole("heading", { level: 2, name: "Settings" })).toHaveFocus();
  });

  it("shows every state with its kind, the default first, and the overlays apart", () => {
    const { panel } = renderPanel("settings");
    const states = within(listUnder(panel, "States")).getAllByRole("img");
    expect(states.map((image) => image.getAttribute("alt"))).toEqual([
      "Settings, default",
      "Settings, empty: no items",
    ]);
    expect(within(listUnder(panel, "Overlays")).getByRole("img")).toHaveAccessibleName(
      "Settings, overlay: menu: Copy, Delete",
    );
  });

  it("lists where the screen comes from and leads to, and opens a screen from there", async () => {
    const { panel, onSelect } = renderPanel("list");
    await userEvent.click(within(listUnder(panel, "Comes from")).getByRole("button", { name: /Home/ }));
    expect(onSelect).toHaveBeenCalledWith("home");
    await userEvent.click(within(listUnder(panel, "Leads to")).getByRole("button", { name: /Detail/ }));
    expect(onSelect).toHaveBeenCalledWith("detail");
    expect(within(panel).getByText("Tap First item")).toBeInTheDocument();
  });

  it("says when nothing leads in or out, and that the app opens on the start screen", () => {
    expect(within(renderPanel("help").panel).getByText("No link found from here yet.")).toBeInTheDocument();
    expect(within(renderPanel("home").panel).getByText("The app opens here.")).toBeInTheDocument();
  });

  it("lists what wasn't tried, on the screen and its overlays, with the reason", () => {
    const { panel } = renderPanel("settings");
    const untried = listUnder(panel, "Not tried");
    expect(
      within(untried)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Sign outNot tried yet", "DeleteSkipped: tapping it could do harm"]);
  });

  it("keeps an element skipped on the screen though its overlay tried one with the same key", () => {
    const map = sampleMap();
    const settings = map.screens.find((each) => each.id === "settings")!;
    settings.tappables.push({ key: "button Delete", name: "Delete", state: "skipped-risky", action: "tap" });
    for (const state of settings.states) {
      if (state.kind === "overlay") state.tappables = [{ ...state.tappables![0]!, state: "tried" }];
    }
    const untried = listUnder(renderPanel("settings", map).panel, "Not tried");
    expect(within(untried).getByText("Delete")).toBeInTheDocument();
  });

  it("shows the screen's area and element count, the paths it's on, and where its code is", () => {
    const { panel } = renderPanel("detail");
    expect(within(panel).getByText("List · 0 elements")).toBeInTheDocument();
    expect(within(listUnder(panel, "On paths")).getByText("Home to Detail")).toBeInTheDocument();
    expect(listUnder(panel, "Code")).toHaveTextContent("Not checked against the code yet.");
  });

  it("shows where the screen's view and each link are in the code, once checked", () => {
    const { panel } = renderPanel("home", checkedMap());
    expect(listUnder(panel, "Code")).toHaveTextContent(
      "In code: HomeScreen.swift:12Home screen · HomeScreen",
    );
    const leadsTo = listUnder(panel, "Leads to");
    expect(within(leadsTo).getByRole("button", { name: /Tap Settings/ })).toHaveTextContent(
      "In code: HomeScreen.swift:30",
    );
    expect(within(leadsTo).getByRole("button", { name: /^List/ })).toHaveTextContent("Not found in code");
    expect(within(panel).getByRole("button", { name: /Tap Back/ })).toHaveTextContent(
      "Can't be checked against code",
    );
  });

  it("says when no view in the code matched a checked screen", () => {
    const { panel } = renderPanel("help", checkedMap());
    expect(listUnder(panel, "Code")).toHaveTextContent("Not sure which view in the code draws this screen.");
  });

  it("leaves out the list of untried elements when everything was tried", () => {
    const { panel } = renderPanel("home");
    expect(within(panel).queryByRole("heading", { name: "Not tried" })).toBeNull();
  });

  it("gives focus back to what opened it when it closes", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const model = mapModel(sampleMap());
    const shown = model.byId.get("home")!;
    const { unmount } = render(
      <ScreenPanel model={model} screen={shown} onSelect={vi.fn()} onClose={vi.fn()} />,
    );
    expect(opener).not.toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("closes on Escape and on its close button", async () => {
    const { panel, onClose } = renderPanel("home");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(within(panel).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
