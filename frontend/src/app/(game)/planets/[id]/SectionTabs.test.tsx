import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SectionTabs } from "@/app/(game)/planets/[id]/SectionTabs";

afterEach(cleanup);

describe("SectionTabs", () => {
  it("marks Buildings as the open tab on the buildings page", () => {
    render(<SectionTabs planetId="p1" active="buildings" />);

    expect(screen.getByRole("link", { name: "Buildings" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Shipyard" }).getAttribute("aria-current")).toBeNull();
  });

  it("marks Shipyard as the open tab on the shipyard page", () => {
    render(<SectionTabs planetId="p1" active="shipyard" />);

    expect(screen.getByRole("link", { name: "Shipyard" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Buildings" }).getAttribute("aria-current")).toBeNull();
  });

  it("marks Fleet as the open tab on the fleet page", () => {
    render(<SectionTabs planetId="p1" active="fleet" />);

    expect(screen.getByRole("link", { name: "Fleet" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Buildings" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Shipyard" }).getAttribute("aria-current")).toBeNull();
  });

  it("marks Research as the open tab on the research page", () => {
    render(<SectionTabs planetId="p1" active="research" />);

    expect(screen.getByRole("link", { name: "Research" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Buildings" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Shipyard" }).getAttribute("aria-current")).toBeNull();
  });

  it("lists the tabs in order: Buildings, Shipyard, Fleet, Research", () => {
    render(<SectionTabs planetId="p1" active="buildings" />);

    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Buildings",
      "Shipyard",
      "Fleet",
      "Research",
    ]);
  });

  it("links each tab to the planet's route", () => {
    render(<SectionTabs planetId="p1" active="buildings" />);

    expect(screen.getByRole("link", { name: "Buildings" }).getAttribute("href")).toBe("/planets/p1/buildings");
    expect(screen.getByRole("link", { name: "Shipyard" }).getAttribute("href")).toBe("/planets/p1/shipyard");
    expect(screen.getByRole("link", { name: "Fleet" }).getAttribute("href")).toBe("/planets/p1/fleet");
    expect(screen.getByRole("link", { name: "Research" }).getAttribute("href")).toBe("/planets/p1/research");
  });
});
