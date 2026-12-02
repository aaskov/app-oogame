"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { useGalaxy } from "@/hooks/useGalaxy";
import { usePlanets } from "@/hooks/usePlanets";
import type { api } from "@/lib/api";

function parseCoordinate(value: string | undefined): number | null {
  if (value === undefined || !/^[0-9]+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return parsed >= 1 ? parsed : null;
}

const NAV_BUTTON_CLASS =
  "min-h-11 min-w-11 rounded border border-accent px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:border-border disabled:text-muted";

export function GalaxyPage({ client }: { client?: typeof api }) {
  const { galaxy: galaxyParam, system: systemParam } = useParams<{ galaxy: string; system: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { planets } = usePlanets(client);
  const galaxy = parseCoordinate(galaxyParam);
  const system = parseCoordinate(systemParam);
  const { system: data, loading, error, retry } = useGalaxy(galaxy, system, client);
  const homePlanet = planets[0];

  if (galaxy === null || system === null || error === 404) {
    const homeHref = homePlanet
      ? `/galaxy/${homePlanet.coordinates.galaxy}/${homePlanet.coordinates.system}`
      : "/homeworld";
    return (
      <main className="flex flex-1 flex-col gap-4 p-4">
        <p role="alert" className="text-sm text-danger">
          This system was not found.
        </p>
        <Link
          href={homeHref}
          className="flex min-h-11 w-fit items-center rounded border border-border px-4 text-sm font-medium"
        >
          Go to the home system
        </Link>
      </main>
    );
  }

  if (error !== null) {
    return (
      <main className="flex flex-1 flex-col gap-4 p-4">
        <p role="alert" className="text-sm text-danger">
          The galaxy could not be read.
        </p>
        <button
          type="button"
          onClick={retry}
          disabled={loading}
          className="flex min-h-11 w-fit items-center rounded border border-accent px-4 text-sm font-medium disabled:cursor-not-allowed disabled:border-border disabled:text-muted"
        >
          {loading ? "Trying again…" : "Try again"}
        </button>
      </main>
    );
  }

  const atFirstSystem = system <= 1;
  const atLastSystem = data ? system >= data.systems_per_galaxy : false;

  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">
        Galaxy [{galaxy}:{system}]
      </h1>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={loading || atFirstSystem}
          onClick={() => router.push(`/galaxy/${galaxy}/${system - 1}`)}
          className={NAV_BUTTON_CLASS}
        >
          Previous system
        </button>
        <button
          type="button"
          disabled={loading || atLastSystem}
          onClick={() => router.push(`/galaxy/${galaxy}/${system + 1}`)}
          className={NAV_BUTTON_CLASS}
        >
          Next system
        </button>
      </div>
      {loading || !data ? (
        <p role="status" className="text-sm text-muted">
          Loading the system…
        </p>
      ) : (
        <ul aria-label="Positions" className="flex flex-col gap-2">
          {data.positions.map((position) => {
            const planet = position.planet;
            const isOwn = !!planet && !!user && planet.username === user.username;
            const isHomePlanet =
              !!homePlanet &&
              homePlanet.coordinates.galaxy === galaxy &&
              homePlanet.coordinates.system === system &&
              homePlanet.coordinates.position === position.position;
            return (
              <li
                key={position.position}
                className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded border border-border bg-surface px-4 py-3"
              >
                <span className="text-sm text-muted">
                  [{galaxy}:{system}:{position.position}]
                </span>
                {planet ? (
                  <span className="text-base font-medium">
                    {planet.name} · {planet.username}
                    {isOwn && <span className="text-accent"> (your planet)</span>}
                  </span>
                ) : (
                  <span className="text-base text-muted">Free</span>
                )}
                {planet && !isHomePlanet && homePlanet && (
                  <Link
                    href={`/planets/${homePlanet.id}/fleet?galaxy=${galaxy}&system=${system}&position=${position.position}`}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded border border-accent px-3 text-sm font-medium"
                  >
                    Send fleet
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
