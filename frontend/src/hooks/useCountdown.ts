"use client";

import { useEffect, useRef, useState } from "react";

function formatMinutesSeconds(secondsLeft: number) {
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// "1h 22m 52s", dropping units that are 0, except "0s" alone for no time left.
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (hours > 0 || minutes > 0) {
    parts.push(`${minutes}m`);
  }
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

// Counts down to finishesAt, ticking each second, and calls onComplete once
// when it reaches 0. 0, not Date.now(): a render must not read the clock
// (see useVault for why). The real time is set from an effect, so the first
// render, on the server and on the client, always returns null. `format`
// defaults to "minutes:seconds" (buildings, research, shipyard); the fleet
// page passes formatDuration for a longer, readable flight time.
export function useCountdown(
  finishesAt: string | undefined,
  onComplete: () => void,
  format: (secondsLeft: number) => string = formatMinutesSeconds,
) {
  const [now, setNow] = useState(0);
  const completedFor = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!finishesAt) {
      return;
    }
    const tick = () => setNow(Date.now());
    const immediate = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(immediate);
      clearInterval(id);
    };
  }, [finishesAt]);

  useEffect(() => {
    if (!finishesAt || now === 0) {
      return;
    }
    if (Date.parse(finishesAt) <= now && completedFor.current !== finishesAt) {
      completedFor.current = finishesAt;
      onComplete();
    }
  }, [finishesAt, now, onComplete]);

  if (!finishesAt || now === 0) {
    return null;
  }
  const secondsLeft = Math.max(0, Math.ceil((Date.parse(finishesAt) - now) / 1000));
  return format(secondsLeft);
}
