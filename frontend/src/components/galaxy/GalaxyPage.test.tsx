import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GalaxyPage } from "@/components/galaxy/GalaxyPage";
import { ada, fakeFetch, galaxySystem, homePlanet } from "@/components/galaxy/fakeFetch";
import { AuthContext } from "@/hooks/useAuth";
import { createApi } from "@/lib/api";

const { useParams, push } = vi.hoisted(() => ({
  useParams: vi.fn(() => ({ galaxy: "1", system: "23" })),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useParams, useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  useParams.mockReturnValue({ galaxy: "1", system: "23" });
  push.mockClear();
});

function renderPage(routes: Parameters<typeof fakeFetch>[0], seen: Request[] = []) {
  const client = createApi(fakeFetch(routes, seen));
  const view = render(
    <AuthContext.Provider
      value={{ user: ada, loading: false, login: vi.fn(), register: vi.fn(), logout: vi.fn() }}
    >
      <GalaxyPage client={client} />
    </AuthContext.Provider>,
  );
  const rerenderPage = () =>
    view.rerender(
      <AuthContext.Provider
        value={{ user: ada, loading: false, login: vi.fn(), register: vi.fn(), logout: vi.fn() }}
      >
        <GalaxyPage client={client} />
      </AuthContext.Provider>,
    );
  return { ...view, seen, rerenderPage };
}

describe("GalaxyPage", () => {
  it("shows the 15 positions in order", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(15);
    expect(items.map((item) => item.textContent)).toEqual(
      galaxySystem.positions.map((position) => {
        if (!position.planet) {
          return `[1:23:${position.position}]Free`;
        }
        const own = position.planet.username === ada.username ? " (your planet)" : "";
        return `[1:23:${position.position}]${position.planet.name} · ${position.planet.username}${own}`;
      }),
    );
  });

  it("shows the planet name and username at an occupied position", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    const items = await screen.findAllByRole("listitem");
    const occupied = items.find((item) => item.textContent?.includes("Homeworld"));
    expect(occupied?.textContent).toContain("Homeworld · ada");
  });

  it("shows that a position is free", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    const items = await screen.findAllByRole("listitem");
    expect(within(items[0]).getByText("Free")).toBeTruthy();
  });

  it("marks the logged-in player's own planet", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    const items = await screen.findAllByRole("listitem");
    const own = items.find((item) => item.textContent?.includes("Homeworld"));
    const other = items.find((item) => item.textContent?.includes("Outpost"));
    expect(own?.textContent).toContain("your planet");
    expect(other?.textContent).not.toContain("your planet");
  });

  it("shows a Send fleet link at an occupied position that is not the home planet", async () => {
    renderPage({
      "GET /galaxy/1/23": { status: 200, body: galaxySystem },
      "GET /planets": { status: 200, body: [homePlanet] },
    });

    const items = await screen.findAllByRole("listitem");
    const outpost = items.find((item) => item.textContent?.includes("Outpost"))!;
    const link = within(outpost).getByRole("link", { name: "Send fleet" });
    expect(link.getAttribute("href")).toBe(`/planets/${homePlanet.id}/fleet?galaxy=1&system=23&position=7`);
  });

  it("shows no Send fleet link on the home planet's own position", async () => {
    renderPage({
      "GET /galaxy/1/23": { status: 200, body: galaxySystem },
      "GET /planets": { status: 200, body: [homePlanet] },
    });

    const items = await screen.findAllByRole("listitem");
    const home = items.find((item) => item.textContent?.includes("Homeworld"))!;
    expect(within(home).queryByRole("link", { name: "Send fleet" })).toBeNull();
  });

  it("shows no Send fleet link on a free position", async () => {
    renderPage({
      "GET /galaxy/1/23": { status: 200, body: galaxySystem },
      "GET /planets": { status: 200, body: [homePlanet] },
    });

    const items = await screen.findAllByRole("listitem");
    const free = items.find((item) => item.textContent === "[1:23:1]Free")!;
    expect(within(free).queryByRole("link", { name: "Send fleet" })).toBeNull();
  });

  it("disables the previous button at system 1", async () => {
    useParams.mockReturnValue({ galaxy: "1", system: "1" });
    renderPage({ "GET /galaxy/1/1": { status: 200, body: { ...galaxySystem, system: 1 } } });

    expect(
      (await screen.findByRole("button", { name: "Previous system" })) as HTMLButtonElement,
    ).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Next system" })).toHaveProperty("disabled", false);
  });

  it("disables the next button at systems_per_galaxy", async () => {
    useParams.mockReturnValue({ galaxy: "1", system: "50" });
    renderPage({
      "GET /galaxy/1/50": { status: 200, body: { ...galaxySystem, system: 50, systems_per_galaxy: 50 } },
    });

    expect(
      (await screen.findByRole("button", { name: "Next system" })) as HTMLButtonElement,
    ).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Previous system" })).toHaveProperty("disabled", false);
  });

  it("goes to the next system on click", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });
    await screen.findByRole("button", { name: "Next system" });

    fireEvent.click(screen.getByRole("button", { name: "Next system" }));

    expect(push).toHaveBeenCalledWith("/galaxy/1/24");
  });

  it("goes to the previous system on click", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });
    await screen.findByRole("button", { name: "Previous system" });

    fireEvent.click(screen.getByRole("button", { name: "Previous system" }));

    expect(push).toHaveBeenCalledWith("/galaxy/1/22");
  });

  it("shows a message and a link to the home system on a 404", async () => {
    renderPage({
      "GET /galaxy/1/23": { status: 404, body: { detail: "Not found" } },
      "GET /planets": { status: 200, body: [homePlanet] },
    });

    expect((await screen.findByRole("alert")).textContent).toBe("This system was not found.");
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Go to the home system" }).getAttribute("href")).toBe(
        `/galaxy/${homePlanet.coordinates.galaxy}/${homePlanet.coordinates.system}`,
      ),
    );
  });

  it("gives each control a 44 px minimum tap target", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    expect((await screen.findByRole("button", { name: "Next system" })).className).toContain("min-h-11");
  });

  it("sends no request for a galaxy or system that is not a whole number of 1 or more", async () => {
    useParams.mockReturnValue({ galaxy: "abc", system: "1" });
    const { seen } = renderPage({ "GET /planets": { status: 200, body: [homePlanet] } });

    expect((await screen.findByRole("alert")).textContent).toBe("This system was not found.");
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Go to the home system" })).toBeTruthy(),
    );
    expect(seen.some((request) => new URL(request.url).pathname === "/galaxy/abc/1")).toBe(false);
    expect(seen.some((request) => new URL(request.url).pathname.startsWith("/galaxy/"))).toBe(false);
  });

  it("sends no request for a galaxy or system below 1", async () => {
    useParams.mockReturnValue({ galaxy: "0", system: "0" });
    const { seen } = renderPage({ "GET /planets": { status: 200, body: [homePlanet] } });

    await screen.findByRole("alert");
    expect(seen.some((request) => new URL(request.url).pathname.startsWith("/galaxy/"))).toBe(false);
  });

  it("shows an error message and a Try again button on a non-404 error, and reads again on click", async () => {
    const { seen } = renderPage({
      "GET /galaxy/1/23": [
        { status: 500, body: { detail: "Boom" } },
        { status: 200, body: galaxySystem },
      ],
    });

    expect((await screen.findByRole("alert")).textContent).toBe("The galaxy could not be read.");
    const retryButton = screen.getByRole("button", { name: "Try again" });
    expect(retryButton.className).toContain("min-h-11");

    fireEvent.click(retryButton);

    await screen.findAllByRole("listitem");
    expect(seen.filter((request) => new URL(request.url).pathname === "/galaxy/1/23")).toHaveLength(2);
  });

  it("shows an error message on a network error", async () => {
    const client = createApi(() => Promise.reject(new Error("network down")));
    render(
      <AuthContext.Provider
        value={{ user: ada, loading: false, login: vi.fn(), register: vi.fn(), logout: vi.fn() }}
      >
        <GalaxyPage client={client} />
      </AuthContext.Provider>,
    );

    expect((await screen.findByRole("alert")).textContent).toBe("The galaxy could not be read.");
  });

  it("shows a loading state before the system arrives, not an empty page", async () => {
    renderPage({ "GET /galaxy/1/23": { status: 200, body: galaxySystem } });

    expect(screen.getByRole("heading", { name: "Galaxy [1:23]" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    expect(screen.getByRole("button", { name: "Next system" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Previous system" })).toHaveProperty("disabled", true);

    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the header and the buttons in place while it loads the next system, and disables them until it is done", async () => {
    const { seen, rerenderPage } = renderPage({
      "GET /galaxy/1/23": { status: 200, body: galaxySystem },
      "GET /galaxy/1/24": { status: 200, body: { ...galaxySystem, system: 24 } },
    });
    await screen.findAllByRole("listitem");

    useParams.mockReturnValue({ galaxy: "1", system: "24" });
    rerenderPage();

    expect(screen.getByRole("heading", { name: "Galaxy [1:24]" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next system" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Previous system" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.getByRole("button", { name: "Next system" })).toHaveProperty("disabled", false);
    expect(screen.getByRole("button", { name: "Previous system" })).toHaveProperty("disabled", false);
    expect(seen.map((request) => new URL(request.url).pathname)).toEqual([
      "/planets",
      "/galaxy/1/23",
      "/galaxy/1/24",
    ]);
  });
});
