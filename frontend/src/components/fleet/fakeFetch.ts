import type { Fleet, FleetOverview, FleetPreview, FleetSent, IncomingFleet, Shipyard, Vault } from "@/lib/api";

type Reply = { status: number; body?: unknown };
type Route = Reply | Reply[];

export const homeworld = {
  id: "b2b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a01",
  name: "Homeworld",
  coordinates: { galaxy: 1, system: 23, position: 4 },
};

export const vault: Vault = {
  planet_id: homeworld.id,
  metal: 10_000,
  crystal: 10_000,
  deuterium: 10_000,
  production_per_hour: { metal: 30, crystal: 15, deuterium: 0 },
  energy: { produced: 22, used: 22 },
  capacity: { metal: 100_000, crystal: 100_000, deuterium: 100_000 },
  calculated_at: "2026-10-19T00:00:00Z",
};

export const shipyard: Shipyard = {
  ships: [
    { kind: "small_cargo", count: 5, cost: { metal: 2000, crystal: 2000, deuterium: 0 }, build_seconds: 2880 },
    { kind: "light_fighter", count: 2, cost: { metal: 3000, crystal: 1000, deuterium: 0 }, build_seconds: 3600 },
  ],
};

export const shipyardWithoutShips: Shipyard = {
  ships: [
    { kind: "small_cargo", count: 0, cost: { metal: 2000, crystal: 2000, deuterium: 0 }, build_seconds: 2880 },
    { kind: "light_fighter", count: 0, cost: { metal: 3000, crystal: 1000, deuterium: 0 }, build_seconds: 3600 },
  ],
};

export const preview: FleetPreview = { distance: 1005, flight_seconds: 4972, fuel: 4, cargo_capacity: 5000 };

export const outboundFleet: Fleet = {
  id: "f1b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a02",
  mission: "transport",
  start: homeworld.coordinates,
  target: { galaxy: 1, system: 23, position: 7 },
  target_name: "Outpost",
  ships: { small_cargo: 1, light_fighter: 0 },
  cargo: { metal: 500, crystal: 0, deuterium: 0 },
  phase: "outbound",
  departs_at: "2026-10-19T00:00:00Z",
  arrives_at: "2026-10-19T01:22:52Z",
  returns_at: "2026-10-19T02:45:44Z",
};

export const returningFleet: Fleet = {
  ...outboundFleet,
  id: "a2b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a03",
  phase: "returning",
};

export const incomingFleet: IncomingFleet = {
  id: "c3b7b8d0-6e1a-4c9e-9b8a-9a9e3d9a1a04",
  mission: "transport",
  username: "grace",
  start: { galaxy: 1, system: 23, position: 7 },
  target: homeworld.coordinates,
  arrives_at: "2026-10-19T00:30:00Z",
};

export const overview: FleetOverview = { fleets: [outboundFleet], incoming: [incomingFleet], max_fleets: 3 };

export const emptyOverview: FleetOverview = { fleets: [], incoming: [], max_fleets: 3 };

export const sentVault: Vault = { ...vault, metal: 9500, deuterium: 9996 };

export const fleetSent: FleetSent = {
  fleet: outboundFleet,
  vault: sentVault,
};

export const shipyardAfterSend: Shipyard = {
  ships: [
    { ...shipyard.ships[0]!, count: 4 },
    shipyard.ships[1]!,
  ],
};

export function fakeFetch(routes: Record<string, Route>, seen: Request[] = []) {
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
