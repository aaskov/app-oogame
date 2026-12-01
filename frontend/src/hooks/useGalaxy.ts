"use client";

import { useEffect, useState } from "react";

import { api as defaultApi, type GalaxySystem } from "@/lib/api";

type Api = typeof defaultApi;

function keyOf(galaxy: number, system: number, attempt: number) {
  return `${galaxy}:${system}:${attempt}`;
}

export function useGalaxy(galaxy: number | null, system: number | null, client: Api = defaultApi) {
  const [data, setData] = useState<GalaxySystem | null>(null);
  const [error, setError] = useState<number | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (galaxy === null || system === null) {
      return;
    }
    let cancelled = false;
    client
      .GET("/galaxy/{galaxy}/{system}", { params: { path: { galaxy, system } } })
      .then(({ data, response }) => {
        if (cancelled) return;
        if (data) {
          setData(data);
          setError(null);
        } else {
          setData(null);
          setError(response.status);
        }
        setLoadedKey(keyOf(galaxy, system, attempt));
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setError(0);
          setLoadedKey(keyOf(galaxy, system, attempt));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [galaxy, system, client, attempt]);

  const retry = () => setAttempt((value) => value + 1);

  if (galaxy === null || system === null) {
    return { system: null, loading: false, error: null, retry };
  }

  return { system: data, loading: keyOf(galaxy, system, attempt) !== loadedKey, error, retry };
}
