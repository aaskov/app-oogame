import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useFleetSend } from "@/hooks/useFleetSend";
import { createApi } from "@/lib/api";
import type { FleetPreview, FleetSent } from "@/lib/api";

afterEach(cleanup);

const planetId = "b2b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a01";
const target = { galaxy: 1, system: 23, position: 7 };
const ships = { small_cargo: 1, light_fighter: 0 };
const cargo = { metal: 500, crystal: 0, deuterium: 0 };

const preview: FleetPreview = { distance: 1005, flight_seconds: 4972, fuel: 4, cargo_capacity: 5000 };

const sent: FleetSent = {
  fleet: {
    id: "f1b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a01",
    mission: "transport",
    start: { galaxy: 1, system: 23, position: 4 },
    target,
    target_name: "Outpost",
    ships,
    cargo,
    phase: "outbound",
    departs_at: "2026-10-19T00:00:00Z",
    arrives_at: "2026-10-19T01:22:52Z",
    returns_at: "2026-10-19T02:45:44Z",
  },
  vault: {
    planet_id: planetId,
    metal: 9500,
    crystal: 10000,
    deuterium: 9996,
    production_per_hour: { metal: 30, crystal: 15, deuterium: 0 },
    energy: { produced: 22, used: 22 },
    capacity: { metal: 10000, crystal: 10000, deuterium: 10000 },
    calculated_at: "2026-10-19T00:00:00Z",
  },
};

type Reply = { status: number; body?: unknown };

function fakeFetch(routes: Record<string, Reply | Reply[]>, seen: Request[] = []) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    seen.push(request);
    const entry = routes[`${request.method} ${new URL(request.url).pathname}`];
    if (!entry) {
      return new Response(null, { status: 404 });
    }
    const route = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]) : entry;
    return new Response(route.body === undefined ? null : JSON.stringify(route.body), {
      status: route.status,
      headers: { "Content-Type": "application/json" },
    });
  };
}

describe("useFleetSend", () => {
  it("previews a fleet with the target and the ships as query parameters", async () => {
    const seen: Request[] = [];
    const client = createApi(
      fakeFetch({ [`GET /planets/${planetId}/fleets/preview`]: { status: 200, body: preview } }, seen),
    );
    const { result } = renderHook(() => useFleetSend(planetId, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.preview(target, ships);
    });

    expect(outcome).toEqual({ status: 200, preview });
    const url = new URL(seen[0]!.url);
    expect(url.searchParams.get("galaxy")).toBe("1");
    expect(url.searchParams.get("system")).toBe("23");
    expect(url.searchParams.get("position")).toBe("7");
    expect(url.searchParams.get("small_cargo")).toBe("1");
    expect(url.searchParams.get("light_fighter")).toBe("0");
  });

  it("returns a preview status without a body on an error", async () => {
    const client = createApi(
      fakeFetch({ [`GET /planets/${planetId}/fleets/preview`]: { status: 422 } }),
    );
    const { result } = renderHook(() => useFleetSend(planetId, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.preview(target, { small_cargo: 0, light_fighter: 0 });
    });

    expect(outcome).toEqual({ status: 422 });
  });

  it("does nothing when preview is called without a planet", async () => {
    const client = createApi(fakeFetch({}));
    const { result } = renderHook(() => useFleetSend(null, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.preview(target, ships);
    });

    expect(outcome).toEqual({ status: 0 });
  });

  it("sends a fleet with the target, the ships, and the cargo in the body", async () => {
    const seen: Request[] = [];
    const client = createApi(
      fakeFetch({ [`POST /planets/${planetId}/fleets`]: { status: 200, body: sent } }, seen),
    );
    const { result } = renderHook(() => useFleetSend(planetId, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.send(target, ships, cargo);
    });

    expect(outcome).toEqual({ status: 200, fleet: sent.fleet, vault: sent.vault });
    const body = await seen[0]!.json();
    expect(body).toEqual({ target, ships, cargo });
  });

  it("returns the detail from a 409 without changing anything", async () => {
    const client = createApi(
      fakeFetch({
        [`POST /planets/${planetId}/fleets`]: {
          status: 409,
          body: { detail: "The player has the maximum of fleets" },
        },
      }),
    );
    const { result } = renderHook(() => useFleetSend(planetId, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.send(target, ships, cargo);
    });

    expect(outcome).toEqual({ status: 409, detail: "The player has the maximum of fleets" });
  });

  it("does nothing when send is called without a planet", async () => {
    const client = createApi(fakeFetch({}));
    const { result } = renderHook(() => useFleetSend(null, client));

    let outcome;
    await act(async () => {
      outcome = await result.current.send(target, ships, cargo);
    });

    expect(outcome).toEqual({ status: 0 });
  });
});
