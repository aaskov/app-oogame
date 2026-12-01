/**
 * The typed API client (docs/adr/0105). Architect-owned (CODEOWNERS).
 *
 * The types come from contracts/openapi.yaml (src/types/api.ts). Use it as
 * api.GET("/auth/me") or api.POST("/auth/login", { body }). The browser sends
 * the httpOnly session cookie with each request.
 */
import createClient from "openapi-fetch";

import type { components, paths } from "@/types/api";

export type Health = components["schemas"]["Health"];
export type User = components["schemas"]["User"];
export type Credentials = components["schemas"]["Credentials"];
export type Planet = components["schemas"]["Planet"];
export type Vault = components["schemas"]["Vault"];
export type Resources = components["schemas"]["Resources"];
export type Amount = components["schemas"]["Amount"];
export type BuildingKind = components["schemas"]["BuildingKind"];
export type Building = components["schemas"]["Building"];
export type BuildingUpgrade = components["schemas"]["BuildingUpgrade"];
export type ShipKind = components["schemas"]["ShipKind"];
export type Ship = components["schemas"]["Ship"];
export type ShipOrder = components["schemas"]["ShipOrder"];
export type Shipyard = components["schemas"]["Shipyard"];
export type ShipOrderRequest = components["schemas"]["ShipOrderRequest"];
export type ShipOrderResult = components["schemas"]["ShipOrderResult"];
export type TechKind = components["schemas"]["TechKind"];
export type Technology = components["schemas"]["Technology"];
export type RunningResearch = components["schemas"]["RunningResearch"];
export type Research = components["schemas"]["Research"];
export type ResearchStart = components["schemas"]["ResearchStart"];
export type Registration = components["schemas"]["Registration"];
export type Username = components["schemas"]["Username"];
export type Coordinates = components["schemas"]["Coordinates"];
export type GalaxySystem = components["schemas"]["GalaxySystem"];
export type GalaxyPosition = components["schemas"]["GalaxyPosition"];
export type GalaxyPlanet = components["schemas"]["GalaxyPlanet"];
export type Mission = components["schemas"]["Mission"];
export type FleetShips = components["schemas"]["FleetShips"];
export type FleetRequest = components["schemas"]["FleetRequest"];
export type FleetPreview = components["schemas"]["FleetPreview"];
export type Fleet = components["schemas"]["Fleet"];
export type IncomingFleet = components["schemas"]["IncomingFleet"];
export type FleetOverview = components["schemas"]["FleetOverview"];
export type FleetSent = components["schemas"]["FleetSent"];
export type Energy = components["schemas"]["Energy"];
export type ApiError = components["schemas"]["Error"];

export const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export function createApi(fetcher: typeof fetch = globalThis.fetch) {
  return createClient<paths>({ baseUrl, credentials: "include", fetch: fetcher });
}

export const api = createApi();

export async function getHealth(client = api): Promise<Health> {
  const { data, response } = await client.GET("/health");
  if (!data) {
    throw new Error(`GET /health failed with status ${response.status}`);
  }
  return data;
}
