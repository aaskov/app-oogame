import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FleetPage } from "@/components/fleet/FleetPage";
import { emptyOverview, fakeFetch, homeworld, shipyard } from "@/components/fleet/fakeFetch";
import { VaultContext } from "@/hooks/useVault";
import { createApi } from "@/lib/api";

const { useParams, useSearchParams } = vi.hoisted(() => ({
  useParams: vi.fn(() => ({ id: homeworld.id })),
  useSearchParams: vi.fn(() => new URLSearchParams()),
}));
vi.mock("next/navigation", () => ({ useParams, useSearchParams }));

afterEach(() => {
  cleanup();
  useSearchParams.mockReturnValue(new URLSearchParams());
});

function renderPage(routes: Parameters<typeof fakeFetch>[0], setVault = vi.fn()) {
  const client = createApi(fakeFetch(routes));
  render(
    <VaultContext.Provider
      value={{ vault: null, amounts: null, loading: false, error: null, setVault, reload: vi.fn() }}
    >
      <FleetPage client={client} />
    </VaultContext.Provider>,
  );
  return { setVault };
}

describe("FleetPage", () => {
  it("renders the send form for the planet from the route", async () => {
    renderPage({
      [`GET /planets/${homeworld.id}/ships`]: { status: 200, body: shipyard },
      "GET /fleets": { status: 200, body: emptyOverview },
    });

    expect(await screen.findByRole("spinbutton", { name: "Small cargo count" })).toBeTruthy();
  });

  it("prefills the target coordinates from the galaxy, system, and position query parameters", async () => {
    useSearchParams.mockReturnValue(new URLSearchParams({ galaxy: "2", system: "15", position: "9" }));
    renderPage({
      [`GET /planets/${homeworld.id}/ships`]: { status: 200, body: shipyard },
      "GET /fleets": { status: 200, body: emptyOverview },
    });

    expect(
      (await screen.findByRole("spinbutton", { name: "Target galaxy" })) as HTMLInputElement,
    ).toHaveProperty("value", "2");
    expect((screen.getByRole("spinbutton", { name: "Target system" }) as HTMLInputElement).value).toBe("15");
    expect((screen.getByRole("spinbutton", { name: "Target position" }) as HTMLInputElement).value).toBe("9");
  });
});
