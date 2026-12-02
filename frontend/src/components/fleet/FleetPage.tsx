"use client";

import { useParams, useSearchParams } from "next/navigation";

import { useVaultContext } from "@/hooks/useVault";
import type { api, Coordinates } from "@/lib/api";
import { FleetView } from "./FleetView";

function parseCoordinate(value: string | null): number | null {
  if (value === null || !/^[0-9]+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return parsed >= 1 ? parsed : null;
}

export function FleetPage({ client }: { client?: typeof api }) {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { setVault, reload: reloadVault } = useVaultContext();

  const galaxy = parseCoordinate(searchParams.get("galaxy"));
  const system = parseCoordinate(searchParams.get("system"));
  const position = parseCoordinate(searchParams.get("position"));
  const prefillTarget: Coordinates | null =
    galaxy !== null && system !== null && position !== null ? { galaxy, system, position } : null;

  return (
    <div className="p-4">
      <FleetView
        planetId={id}
        client={client}
        prefillTarget={prefillTarget}
        onSent={setVault}
        reloadVault={reloadVault}
      />
    </div>
  );
}
