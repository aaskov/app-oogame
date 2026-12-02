import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useFleets } from "@/hooks/useFleets";
import { createApi } from "@/lib/api";
import type { FleetOverview } from "@/lib/api";

afterEach(cleanup);

const overview: FleetOverview = {
  fleets: [
    {
      id: "f1b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a01",
      mission: "transport",
      start: { galaxy: 1, system: 23, position: 4 },
      target: { galaxy: 1, system: 23, position: 7 },
      target_name: "Outpost",
      ships: { small_cargo: 1, light_fighter: 0 },
      cargo: { metal: 100, crystal: 0, deuterium: 0 },
      phase: "outbound",
      departs_at: "2026-10-19T00:00:00Z",
      arrives_at: "2026-10-19T01:22:52Z",
      returns_at: "2026-10-19T02:45:44Z",
    },
  ],
  incoming: [],
  max_fleets: 3,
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

describe("useFleets", () => {
  it("reads the fleet overview of the player", async () => {
    const client = createApi(fakeFetch({ "GET /fleets": { status: 200, body: overview } }));
    const { result } = renderHook(() => useFleets(client));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.overview).toEqual(overview);
  });

  it("sets the error status on a non-200 response", async () => {
    const client = createApi(fakeFetch({ "GET /fleets": { status: 401, body: { detail: "No valid session" } } }));
    const { result } = renderHook(() => useFleets(client));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.overview).toBeNull();
    expect(result.current.error).toBe(401);
  });

  it("reloads the overview on demand, for example when a countdown reaches 0", async () => {
    const reloaded: FleetOverview = { ...overview, fleets: [] };
    const seen: Request[] = [];
    const client = createApi(
      fakeFetch(
        {
          "GET /fleets": [
            { status: 200, body: overview },
            { status: 200, body: reloaded },
          ],
        },
        seen,
      ),
    );
    const { result } = renderHook(() => useFleets(client));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.reload();
    });

    expect(result.current.overview).toEqual(reloaded);
    expect(seen).toHaveLength(2);
  });
});
