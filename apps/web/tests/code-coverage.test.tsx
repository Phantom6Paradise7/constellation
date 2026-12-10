import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Gallery } from "../src/gallery.js";
import { mapModel } from "../src/map-model.js";
import { TopBar } from "../src/top-bar.js";
import { checkedMap, sampleMap } from "./helpers/maps.js";

const renderGallery = (model = mapModel(checkedMap())) =>
  render(<Gallery model={model} selectedId={undefined} onShowPath={() => undefined} />);

describe("code coverage", () => {
  it("shows in the top bar how many of the code's screens were found", () => {
    render(<TopBar model={mapModel(checkedMap())} view="gallery" onViewChange={() => undefined} />);
    expect(screen.getByText("Reached 4 of the 5 SwiftUI screens in your code")).toBeInTheDocument();
  });

  it("lists the screens not reached yet in the gallery, with where each is and how the code opens it", () => {
    renderGallery();
    const section = screen.getByRole("region", { name: "Not reached yet" });
    expect(within(section).getByText("About screen")).toBeInTheDocument();
    expect(within(section).getByText("AboutScreen · AboutScreen.swift:4")).toBeInTheDocument();
    expect(section).toHaveTextContent("Opens from Settings as a push · SettingsView.swift:40");
  });

  it("leaves both out for a map not checked against the code", () => {
    renderGallery(mapModel(sampleMap()));
    expect(screen.queryByRole("region", { name: "Not reached yet" })).toBeNull();
  });
});
