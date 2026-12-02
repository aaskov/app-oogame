"use client";

import { useCallback } from "react";

import {
  api as defaultApi,
  type Coordinates,
  type Fleet,
  type FleetPreview,
  type FleetShips,
  type Resources,
  type Vault,
} from "@/lib/api";

type Api = typeof defaultApi;

export type PreviewResult = { status: number; preview?: FleetPreview };
export type SendResult = { status: number; fleet?: Fleet; vault?: Vault; detail?: string };

// Both calls use the formulas of docs/adr/0119, which live only in the
// backend. The preview changes nothing; the send takes the ships, the
// cargo, and the fuel from the planet, in one transaction.
export function useFleetSend(planetId: string | null, client: Api = defaultApi) {
  const preview = useCallback(
    async (target: Coordinates, ships: FleetShips): Promise<PreviewResult> => {
      if (!planetId) {
        return { status: 0 };
      }
      const { data, response } = await client.GET("/planets/{planet_id}/fleets/preview", {
        params: {
          path: { planet_id: planetId },
          query: {
            galaxy: target.galaxy,
            system: target.system,
            position: target.position,
            small_cargo: ships.small_cargo,
            light_fighter: ships.light_fighter,
          },
        },
      });
      if (!data) {
        return { status: response.status };
      }
      return { status: response.status, preview: data };
    },
    [planetId, client],
  );

  const send = useCallback(
    async (target: Coordinates, ships: FleetShips, cargo: Resources): Promise<SendResult> => {
      if (!planetId) {
        return { status: 0 };
      }
      const { data, error, response } = await client.POST("/planets/{planet_id}/fleets", {
        params: { path: { planet_id: planetId } },
        body: { target, ships, cargo },
      });
      if (!data) {
        return { status: response.status, detail: error?.detail };
      }
      return { status: response.status, fleet: data.fleet, vault: data.vault };
    },
    [planetId, client],
  );

  return { preview, send };
}
