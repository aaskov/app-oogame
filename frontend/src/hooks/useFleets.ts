"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api as defaultApi, type FleetOverview } from "@/lib/api";

type Api = typeof defaultApi;

export function useFleets(client: Api = defaultApi) {
  const [overview, setOverview] = useState<FleetOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<number | null>(null);
  const latestReload = useRef(0);

  useEffect(() => {
    let cancelled = false;
    client
      .GET("/fleets")
      .then(({ data, response }) => {
        if (cancelled) return;
        if (data) {
          setOverview(data);
          setError(null);
        } else {
          setOverview(null);
          setError(response.status);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setOverview(null);
          setError(0);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Used to pick up a fleet that completes on read (docs/adr/0119) once a
  // countdown reaches 0, and after a send.
  const reload = useCallback(async () => {
    const reloadId = ++latestReload.current;
    try {
      const { data, response } = await client.GET("/fleets");
      if (reloadId !== latestReload.current) {
        return;
      }
      if (data) {
        setOverview(data);
        setError(null);
      } else {
        setError(response.status);
      }
    } catch {
      // The overview from before stays on screen.
    }
  }, [client]);

  return { overview, loading, error, reload };
}
