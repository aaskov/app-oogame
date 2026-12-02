import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FleetView } from "@/components/fleet/FleetView";
import {
  emptyOverview,
  fakeFetch,
  fleetSent,
  homeworld,
  incomingFleet,
  outboundFleet,
  overview,
  preview,
  returningFleet,
  shipyard,
  shipyardAfterSend,
  shipyardWithoutShips,
} from "@/components/fleet/fakeFetch";
import { createApi } from "@/lib/api";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-10-19T00:00:00Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const shipsRoute = `GET /planets/${homeworld.id}/ships`;
const previewRoute = `GET /planets/${homeworld.id}/fleets/preview`;
const sendRoute = `POST /planets/${homeworld.id}/fleets`;
const fleetsRoute = "GET /fleets";

function renderView(
  routes: Parameters<typeof fakeFetch>[0],
  onSent = vi.fn(),
  prefillTarget: { galaxy: number; system: number; position: number } | null = null,
  seen: Request[] = [],
  reloadVault = vi.fn(),
) {
  const client = createApi(fakeFetch(routes, seen));
  render(
    <FleetView
      planetId={homeworld.id}
      client={client}
      prefillTarget={prefillTarget}
      onSent={onSent}
      reloadVault={reloadVault}
    />,
  );
  return { onSent, seen, reloadVault };
}

async function fillValidForm() {
  fireEvent.change(screen.getByRole("spinbutton", { name: "Target galaxy" }), { target: { value: "1" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Target system" }), { target: { value: "23" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Target position" }), { target: { value: "7" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Small cargo count" }), { target: { value: "1" } });
  await screen.findByText(/Flight time:/);
}

describe("FleetView", () => {
  it("renders nothing without a selected planet", () => {
    render(
      <FleetView
        planetId={null}
        client={createApi(fakeFetch({}))}
        prefillTarget={null}
        onSent={vi.fn()}
        reloadVault={vi.fn()}
      />,
    );

    expect(screen.queryByRole("region", { name: "Send a fleet" })).toBeNull();
  });

  it("shows 'This planet was not found.' when the ships 404", async () => {
    renderView({
      [shipsRoute]: { status: 404, body: { detail: "Not found" } },
      [fleetsRoute]: { status: 200, body: emptyOverview },
    });

    expect((await screen.findByRole("alert")).textContent).toBe("This planet was not found.");
  });

  it("shows the target coordinate inputs, a count for each ship kind, and cargo inputs", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });

    expect(screen.getByRole("spinbutton", { name: "Target galaxy" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Target system" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Target position" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Small cargo count" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Light fighter count" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Metal cargo" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Crystal cargo" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Deuterium cargo" })).toBeTruthy();
  });

  it("clamps a ship count between 0 and the ships on the planet", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });
    const input = (await screen.findByRole("spinbutton", {
      name: "Small cargo count",
    })) as HTMLInputElement;

    fireEvent.change(input, { target: { value: "-3" } });
    expect(input.value).toBe("0");

    fireEvent.change(input, { target: { value: "1000" } });
    expect(input.value).toBe("5");
  });

  it("shows no preview for a fleet without ships", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Target galaxy" }), { target: { value: "1" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Target system" }), { target: { value: "23" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Target position" }), { target: { value: "7" } });

    expect(screen.queryByText(/Flight time:/)).toBeNull();
  });

  it("reads the preview and shows the flight time, the fuel, and the cargo capacity", async () => {
    const { seen } = renderView(
      {
        [shipsRoute]: { status: 200, body: shipyard },
        [fleetsRoute]: { status: 200, body: emptyOverview },
        [previewRoute]: { status: 200, body: preview },
      },
      vi.fn(),
      null,
      [],
    );
    await screen.findByRole("spinbutton", { name: "Small cargo count" });

    await fillValidForm();

    expect(screen.getByText(/Flight time: 1h 22m 52s/)).toBeTruthy();
    expect(screen.getByText(/Fuel: 4 deuterium/)).toBeTruthy();
    expect(screen.getByText(/Cargo capacity: 5,000/)).toBeTruthy();
    const previewRequest = seen.find((r) => new URL(r.url).pathname === `/planets/${homeworld.id}/fleets/preview`);
    const url = new URL(previewRequest!.url);
    expect(url.searchParams.get("galaxy")).toBe("1");
    expect(url.searchParams.get("system")).toBe("23");
    expect(url.searchParams.get("position")).toBe("7");
    expect(url.searchParams.get("small_cargo")).toBe("1");
  });

  it("disables the send button for a fleet without ships", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Target galaxy" }), { target: { value: "1" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Target system" }), { target: { value: "23" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Target position" }), { target: { value: "7" } });

    expect((screen.getByRole("button", { name: "Send fleet" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables the send button for a cargo larger than the cargo capacity", async () => {
    renderView({
      [shipsRoute]: { status: 200, body: shipyard },
      [fleetsRoute]: { status: 200, body: emptyOverview },
      [previewRoute]: { status: 200, body: preview },
    });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });
    await fillValidForm();
    expect((screen.getByRole("button", { name: "Send fleet" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByRole("spinbutton", { name: "Metal cargo" }), { target: { value: "9000" } });

    expect((screen.getByRole("button", { name: "Send fleet" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables the send button when the player has max_fleets fleets", async () => {
    const atMax = { fleets: [outboundFleet, returningFleet, { ...outboundFleet, id: "x" }], incoming: [], max_fleets: 3 };
    renderView({
      [shipsRoute]: { status: 200, body: shipyard },
      [fleetsRoute]: { status: 200, body: atMax },
      [previewRoute]: { status: 200, body: preview },
    });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });
    await fillValidForm();

    expect((screen.getByRole("button", { name: "Send fleet" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("enables the send button for a valid fleet under the max_fleets limit", async () => {
    renderView({
      [shipsRoute]: { status: 200, body: shipyard },
      [fleetsRoute]: { status: 200, body: emptyOverview },
      [previewRoute]: { status: 200, body: preview },
    });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });
    await fillValidForm();

    expect((screen.getByRole("button", { name: "Send fleet" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the detail from a 409 on send", async () => {
    renderView({
      [shipsRoute]: { status: 200, body: shipyard },
      [fleetsRoute]: { status: 200, body: emptyOverview },
      [previewRoute]: { status: 200, body: preview },
      [sendRoute]: { status: 409, body: { detail: "The player has the maximum of fleets" } },
    });
    await screen.findByRole("spinbutton", { name: "Small cargo count" });
    await fillValidForm();

    fireEvent.click(screen.getByRole("button", { name: "Send fleet" }));

    expect((await screen.findByRole("alert")).textContent).toBe("The player has the maximum of fleets");
  });

  it("reports the vault and reloads the ships and the fleets after a send", async () => {
    const onSent = vi.fn();
    const { seen } = renderView(
      {
        [shipsRoute]: [{ status: 200, body: shipyard }, { status: 200, body: shipyardAfterSend }],
        [fleetsRoute]: [{ status: 200, body: emptyOverview }, { status: 200, body: overview }],
        [previewRoute]: { status: 200, body: preview },
        [sendRoute]: { status: 200, body: fleetSent },
      },
      onSent,
    );
    await screen.findByRole("spinbutton", { name: "Small cargo count" });
    await fillValidForm();

    fireEvent.click(screen.getByRole("button", { name: "Send fleet" }));

    await waitFor(() => expect(onSent).toHaveBeenCalledWith(fleetSent.vault));
    await waitFor(() =>
      expect(seen.filter((r) => new URL(r.url).pathname === `/planets/${homeworld.id}/ships`)).toHaveLength(2),
    );
    await waitFor(() => expect(seen.filter((r) => new URL(r.url).pathname === "/fleets")).toHaveLength(2));
    expect((screen.getByRole("spinbutton", { name: "Small cargo count" }) as HTMLInputElement).value).toBe("0");
    expect((screen.getByRole("spinbutton", { name: "Metal cargo" }) as HTMLInputElement).value).toBe("0");
  });

  it("shows 'fleets in flight / max_fleets'", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: overview } });

    expect(await screen.findByText("1 / 3 fleets in flight")).toBeTruthy();
  });

  it("lists a fleet of the player with the target name, the coordinates, the ships, the cargo, and the phase", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: overview } });

    const item = (await screen.findAllByRole("listitem"))[0]!;
    expect(within(item).getByText("Outpost [1:23:7]")).toBeTruthy();
    expect(within(item).getByText("1 small cargo")).toBeTruthy();
    expect(within(item).getByText("500 metal")).toBeTruthy();
    expect(within(item).getByText(/Outbound/)).toBeTruthy();
  });

  it("counts down to the arrival for an outbound fleet, and reads the fleets again at 0", async () => {
    const seen: Request[] = [];
    const outboundOnly = { ...overview, incoming: [] };
    renderView(
      {
        [shipsRoute]: { status: 200, body: shipyard },
        [fleetsRoute]: [{ status: 200, body: outboundOnly }, { status: 200, body: emptyOverview }],
      },
      vi.fn(),
      null,
      seen,
    );
    const fleetsRegion = await screen.findByRole("region", { name: "Fleets" });
    await within(fleetsRegion).findByText(/Arrives in/);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4972 * 1000);
    });

    await waitFor(() => expect(seen.filter((r) => new URL(r.url).pathname === "/fleets")).toHaveLength(2));
  });

  it("counts down to the return for a returning fleet", async () => {
    const withReturning = { ...overview, fleets: [returningFleet] };
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: withReturning } });

    expect(await screen.findByText(/Returns in/)).toBeTruthy();
  });

  it("reads the fleets and the shipyard again when a returning fleet's countdown reaches 0", async () => {
    const seen: Request[] = [];
    const withReturning = { ...overview, fleets: [returningFleet], incoming: [] };
    renderView(
      {
        [shipsRoute]: [{ status: 200, body: shipyard }, { status: 200, body: shipyardAfterSend }],
        [fleetsRoute]: [{ status: 200, body: withReturning }, { status: 200, body: emptyOverview }],
      },
      vi.fn(),
      null,
      seen,
    );
    await screen.findByText(/Returns in/);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9944 * 1000);
    });

    await waitFor(() => expect(seen.filter((r) => new URL(r.url).pathname === "/fleets")).toHaveLength(2));
    await waitFor(() =>
      expect(seen.filter((r) => new URL(r.url).pathname === `/planets/${homeworld.id}/ships`)).toHaveLength(2),
    );
  });

  it("lists an incoming fleet with the sender's username, the start, the target, and a countdown", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: overview } });

    const region = await screen.findByRole("region", { name: "Incoming fleets" });
    expect(within(region).getByText("grace")).toBeTruthy();
    expect(within(region).getByText("From [1:23:7] to [1:23:4]")).toBeTruthy();
    expect(await within(region).findByText(/Arrives in/)).toBeTruthy();
  });

  it("gives the incoming list a heading", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });

    expect(await screen.findByRole("heading", { name: "Incoming fleets" })).toBeTruthy();
  });

  it("shows 'No fleets in flight' when the player has no fleets", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });

    const region = await screen.findByRole("region", { name: "Fleets" });
    expect(within(region).getByText("No fleets in flight")).toBeTruthy();
  });

  it("shows 'No incoming fleets' when there are none", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });

    const region = await screen.findByRole("region", { name: "Incoming fleets" });
    expect(within(region).getByText("No incoming fleets")).toBeTruthy();
  });

  it("reads the vault again when an incoming fleet's countdown reaches 0", async () => {
    const incomingOnly = { ...overview, fleets: [], incoming: [incomingFleet] };
    const { reloadVault } = renderView({
      [shipsRoute]: { status: 200, body: shipyard },
      [fleetsRoute]: [{ status: 200, body: incomingOnly }, { status: 200, body: emptyOverview }],
    });
    await screen.findByText(/Arrives in/);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    });

    await waitFor(() => expect(reloadVault).toHaveBeenCalled());
  });

  it("prefills the target coordinates", async () => {
    renderView(
      { [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } },
      vi.fn(),
      { galaxy: 2, system: 15, position: 9 },
    );
    await screen.findByRole("spinbutton", { name: "Small cargo count" });

    expect((screen.getByRole("spinbutton", { name: "Target galaxy" }) as HTMLInputElement).value).toBe("2");
    expect((screen.getByRole("spinbutton", { name: "Target system" }) as HTMLInputElement).value).toBe("15");
    expect((screen.getByRole("spinbutton", { name: "Target position" }) as HTMLInputElement).value).toBe("9");
  });

  it("disables the ship count input when the planet has none of that ship", async () => {
    renderView({
      [shipsRoute]: { status: 200, body: shipyardWithoutShips },
      [fleetsRoute]: { status: 200, body: emptyOverview },
    });

    expect(
      (await screen.findByRole("spinbutton", { name: "Small cargo count" })) as HTMLInputElement,
    ).toHaveProperty("disabled", true);
  });

  it("gives the send button a 44 px minimum tap target", async () => {
    renderView({ [shipsRoute]: { status: 200, body: shipyard }, [fleetsRoute]: { status: 200, body: emptyOverview } });

    expect((await screen.findByRole("button", { name: "Send fleet" })).className).toContain("min-h-11");
  });
});
