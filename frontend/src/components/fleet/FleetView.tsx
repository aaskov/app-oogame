"use client";

import { useEffect, useState } from "react";

import { formatDuration, useCountdown } from "@/hooks/useCountdown";
import { useFleetSend } from "@/hooks/useFleetSend";
import { useFleets } from "@/hooks/useFleets";
import { useShipyard } from "@/hooks/useShipyard";
import type {
  api,
  Coordinates,
  Fleet,
  FleetPreview,
  FleetShips,
  IncomingFleet,
  Resources,
  ShipKind,
  Vault,
} from "@/lib/api";

const SHIP_NAMES: Record<ShipKind, string> = {
  small_cargo: "Small cargo",
  light_fighter: "Light fighter",
};

function format(value: number) {
  return value.toLocaleString("en-US");
}

function coordinatesText({ galaxy, system, position }: Coordinates) {
  return `[${galaxy}:${system}:${position}]`;
}

function shipsText(ships: FleetShips) {
  const parts: string[] = [];
  if (ships.small_cargo > 0) {
    parts.push(`${format(ships.small_cargo)} small cargo`);
  }
  if (ships.light_fighter > 0) {
    parts.push(`${format(ships.light_fighter)} light fighter`);
  }
  return parts.length > 0 ? parts.join(", ") : "No ships";
}

function cargoText(cargo: Resources) {
  const parts: string[] = [];
  if (cargo.metal > 0) {
    parts.push(`${format(cargo.metal)} metal`);
  }
  if (cargo.crystal > 0) {
    parts.push(`${format(cargo.crystal)} crystal`);
  }
  if (cargo.deuterium > 0) {
    parts.push(`${format(cargo.deuterium)} deuterium`);
  }
  return parts.length > 0 ? parts.join(", ") : "No cargo";
}

function parsePositiveInt(value: string): number | null {
  if (!/^[0-9]+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return parsed >= 1 ? parsed : null;
}

function FleetListItem({
  fleet,
  onArrival,
  onReturn,
}: {
  fleet: Fleet;
  onArrival: () => void;
  onReturn: () => void;
}) {
  const finishesAt = fleet.phase === "outbound" ? fleet.arrives_at : fleet.returns_at;
  const countdownText = useCountdown(finishesAt, fleet.phase === "outbound" ? onArrival : onReturn, formatDuration);

  return (
    <li className="flex flex-col gap-1 border-b border-border pb-3">
      <p className="font-medium">
        {fleet.target_name} {coordinatesText(fleet.target)}
      </p>
      <p className="text-sm text-muted">{shipsText(fleet.ships)}</p>
      <p className="text-sm text-muted">{cargoText(fleet.cargo)}</p>
      <p className="text-sm text-muted">
        {fleet.phase === "outbound" ? "Outbound" : "Returning"}
        {countdownText &&
          ` · ${fleet.phase === "outbound" ? "Arrives in" : "Returns in"} ${countdownText}`}
      </p>
    </li>
  );
}

function IncomingFleetListItem({ fleet, onArrival }: { fleet: IncomingFleet; onArrival: () => void }) {
  const countdownText = useCountdown(fleet.arrives_at, onArrival, formatDuration);

  return (
    <li className="flex flex-col gap-1 border-b border-border pb-3">
      <p className="font-medium">{fleet.username}</p>
      <p className="text-sm text-muted">
        From {coordinatesText(fleet.start)} to {coordinatesText(fleet.target)}
      </p>
      {countdownText && <p className="text-sm text-muted">Arrives in {countdownText}</p>}
    </li>
  );
}

export function FleetView({
  planetId,
  client,
  prefillTarget,
  onSent,
  reloadVault,
}: {
  planetId: string | null;
  client?: typeof api;
  prefillTarget: Coordinates | null;
  onSent: (vault: Vault) => void;
  reloadVault: () => void;
}) {
  const { shipyard, loading: shipyardLoading, error: shipyardError, reload: reloadShipyard } = useShipyard(
    planetId,
    client,
  );
  const { overview, loading: overviewLoading, reload: reloadFleets } = useFleets(client);
  const { preview, send } = useFleetSend(planetId, client);

  const [target, setTarget] = useState({
    galaxy: prefillTarget ? String(prefillTarget.galaxy) : "",
    system: prefillTarget ? String(prefillTarget.system) : "",
    position: prefillTarget ? String(prefillTarget.position) : "",
  });
  const [counts, setCounts] = useState<Record<ShipKind, number>>({ small_cargo: 0, light_fighter: 0 });
  const [cargo, setCargo] = useState<Record<"metal" | "crystal" | "deuterium", number>>({
    metal: 0,
    crystal: 0,
    deuterium: 0,
  });
  const [previewData, setPreviewData] = useState<FleetPreview | null>(null);
  const [sendError, setSendError] = useState<{ status: number; detail?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [actionPlanetId, setActionPlanetId] = useState(planetId);

  if (planetId !== actionPlanetId) {
    setActionPlanetId(planetId);
    setSendError(null);
    setSending(false);
  }

  const ships = shipyard?.ships ?? [];
  const totalShips = counts.small_cargo + counts.light_fighter;

  const galaxyNumber = parsePositiveInt(target.galaxy);
  const systemNumber = parsePositiveInt(target.system);
  const positionNumber = parsePositiveInt(target.position);
  const targetValid =
    galaxyNumber !== null && systemNumber !== null && positionNumber !== null && positionNumber <= 15;
  const showPreview = totalShips > 0 && targetValid;

  // The preview changes nothing and the backend owns every formula
  // (docs/adr/0119), so each change to the target or the ships asks it again.
  // A fleet without ships, or an invalid target, has nothing to preview
  // (showPreview guards the effect below), so previewData only ever holds a
  // value for the ships and the target that are selected right now.
  useEffect(() => {
    if (!showPreview) {
      return;
    }
    let cancelled = false;
    preview(
      { galaxy: galaxyNumber!, system: systemNumber!, position: positionNumber! },
      { small_cargo: counts.small_cargo, light_fighter: counts.light_fighter },
    ).then((result) => {
      if (!cancelled) {
        setPreviewData(result.preview ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [preview, showPreview, galaxyNumber, systemNumber, positionNumber, counts.small_cargo, counts.light_fighter]);

  if (!planetId || shipyardLoading || overviewLoading) {
    return null;
  }

  if (shipyardError === 404) {
    return (
      <p role="alert" className="text-sm text-danger">
        This planet was not found.
      </p>
    );
  }

  const effectivePreview = showPreview ? previewData : null;
  const cargoTotal = cargo.metal + cargo.crystal + cargo.deuterium;
  const cargoExceedsCapacity = effectivePreview !== null && cargoTotal > effectivePreview.cargo_capacity;
  const fleetsInFlight = overview?.fleets.length ?? 0;
  const maxFleets = overview?.max_fleets ?? 0;
  const atMaxFleets = overview !== null && fleetsInFlight >= maxFleets;
  const sendDisabled = sending || !effectivePreview || cargoExceedsCapacity || atMaxFleets;

  async function handleSend() {
    if (!effectivePreview || galaxyNumber === null || systemNumber === null || positionNumber === null) {
      return;
    }
    setSending(true);
    setSendError(null);
    const result = await send(
      { galaxy: galaxyNumber, system: systemNumber, position: positionNumber },
      { small_cargo: counts.small_cargo, light_fighter: counts.light_fighter },
      { metal: cargo.metal, crystal: cargo.crystal, deuterium: cargo.deuterium },
    );
    setSending(false);
    if (result.vault) {
      onSent(result.vault);
      setCounts({ small_cargo: 0, light_fighter: 0 });
      setCargo({ metal: 0, crystal: 0, deuterium: 0 });
      reloadShipyard();
      reloadFleets();
    } else {
      setSendError({ status: result.status, detail: result.detail });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Send a fleet" className="flex flex-col gap-4">
        {sendError?.status === 409 && (
          <p role="alert" className="text-sm text-danger">
            {sendError.detail}
          </p>
        )}
        {sendError?.status === 404 && (
          <p role="alert" className="text-sm text-danger">
            This planet was not found.
          </p>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">Target</legend>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              aria-label="Target galaxy"
              value={target.galaxy}
              onChange={(e) => setTarget((prev) => ({ ...prev, galaxy: e.target.value }))}
              className="min-h-11 w-16 rounded border border-border px-2 py-1 text-sm"
            />
            <input
              type="number"
              min={1}
              aria-label="Target system"
              value={target.system}
              onChange={(e) => setTarget((prev) => ({ ...prev, system: e.target.value }))}
              className="min-h-11 w-16 rounded border border-border px-2 py-1 text-sm"
            />
            <input
              type="number"
              min={1}
              max={15}
              aria-label="Target position"
              value={target.position}
              onChange={(e) => setTarget((prev) => ({ ...prev, position: e.target.value }))}
              className="min-h-11 w-16 rounded border border-border px-2 py-1 text-sm"
            />
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">Ships</legend>
          {ships.map((ship) => {
            const name = SHIP_NAMES[ship.kind];
            return (
              <label key={ship.kind} className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {name} <span className="text-muted">(on planet: {format(ship.count)})</span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={ship.count}
                  aria-label={`${name} count`}
                  value={counts[ship.kind]}
                  disabled={ship.count === 0}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    const clamped = Number.isFinite(parsed)
                      ? Math.min(ship.count, Math.max(0, Math.trunc(parsed)))
                      : 0;
                    setCounts((prev) => ({ ...prev, [ship.kind]: clamped }));
                  }}
                  className="min-h-11 w-20 rounded border border-border px-2 py-1 text-sm disabled:text-muted"
                />
              </label>
            );
          })}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">Cargo</legend>
          {(["metal", "crystal", "deuterium"] as const).map((kind) => (
            <label key={kind} className="flex items-center justify-between gap-2">
              <span className="text-sm capitalize">{kind}</span>
              <input
                type="number"
                min={0}
                aria-label={`${kind.charAt(0).toUpperCase()}${kind.slice(1)} cargo`}
                value={cargo[kind]}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  const clamped = Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
                  setCargo((prev) => ({ ...prev, [kind]: clamped }));
                }}
                className="min-h-11 w-24 rounded border border-border px-2 py-1 text-sm"
              />
            </label>
          ))}
        </fieldset>
        {effectivePreview && (
          <p className="text-sm text-muted">
            Flight time: {formatDuration(effectivePreview.flight_seconds)} · Fuel:{" "}
            {format(effectivePreview.fuel)} deuterium · Cargo capacity: {format(effectivePreview.cargo_capacity)}
          </p>
        )}
        <button
          type="button"
          disabled={sendDisabled}
          onClick={handleSend}
          className="min-h-11 min-w-11 self-start rounded border border-accent px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:border-border disabled:text-muted"
        >
          Send fleet
        </button>
      </section>
      <section aria-label="Fleets" className="flex flex-col gap-3">
        <p className="text-sm font-medium">
          {fleetsInFlight} / {maxFleets} fleets in flight
        </p>
        {fleetsInFlight === 0 ? (
          <p className="text-sm text-muted">No fleets in flight</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {(overview?.fleets ?? []).map((fleet) => (
              <FleetListItem
                key={fleet.id}
                fleet={fleet}
                onArrival={reloadFleets}
                onReturn={() => {
                  reloadFleets();
                  reloadShipyard();
                }}
              />
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Incoming fleets" className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Incoming fleets</h2>
        {(overview?.incoming.length ?? 0) === 0 ? (
          <p className="text-sm text-muted">No incoming fleets</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {(overview?.incoming ?? []).map((fleet) => (
              <IncomingFleetListItem
                key={fleet.id}
                fleet={fleet}
                onArrival={() => {
                  reloadFleets();
                  reloadVault();
                }}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
