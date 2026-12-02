# 0119 — Fleets: transport to a planet, fuel, three fleets, completed on read

**Status:** Accepted · 2026-12-01

## Context

The shipyard builds ships (ADR 0115), and each planet has coordinates
(ADR 0118). The ships have no use yet. In OGame, a fleet flies from one
planet to another planet with a mission.

## Decision

- **One mission, `transport`.** A fleet flies from a planet of the player to
  an occupied position. The target can be a planet of another player. At the
  arrival, the cargo goes into the target vault, and the ships fly back to
  the start planet. Deploy, colonize, espionage, and attack come later.
- **The ships:**

  | Ship | Speed | Cargo | Fuel (base) |
  |---|---|---|---|
  | `small_cargo` | 5000 | 5000 | 10 |
  | `light_fighter` | 12500 | 50 | 20 |

  The slowest ship sets the speed of the fleet. The cargo capacity is the sum
  of the cargo of each ship.
- **The distance** from the start `(g1, s1, p1)` to the target `(g2, s2, p2)`:
  1. If `g1 ≠ g2`: `20000 · |g1 − g2|`.
  2. Else if `s1 ≠ s2`: `2700 + 95 · |s1 − s2|`.
  3. Else: `1000 + 5 · |p1 − p2|`.
- **The flight time** of one way in seconds, at 100 % speed, rounded down, at
  least 1: `(10 + 3500 · sqrt(10 · distance / speed)) / GAME_SPEED`. The
  return flight takes the same time. One small cargo to the next position in
  the same system: distance 1005, 4972 seconds at speed 1.
- **The fuel** in deuterium, for the outbound and the return flight:
  `2 · (1 + floor(Σ base · count · distance / 8750))`. (8750 is
  35000 / 4, the OGame factor at 100 % speed.) The fuel does not use the
  cargo capacity. One small cargo at distance 1005: `2 · (1 + 1) = 4`.
- **At most `MAX_FLEETS` fleets for each player** at one time. The default
  is 3. Computer technology can raise it later. A fleet counts until its
  ships are back.
- **The tables.** `fleets` has the mission, the start planet, the target
  planet, the cargo, `delivered`, `departs_at`, `arrives_at`, and
  `returns_at`. `fleet_ships` has the count of each kind. The row is deleted
  when the ships are back.
- **Send a fleet** (`send_fleet`), in one transaction:
  1. Complete the events that are due (see below).
  2. Find the planet at the target coordinates. If there is none: 409.
  3. If the target is the start planet: 409.
  4. If the player has `MAX_FLEETS` fleets: 409.
  5. If the planet has too few complete ships of a kind: 409.
  6. If the cargo is larger than the cargo capacity: 409.
  7. Store the amounts of the start planet up to now. If the vault has too
     little for the cargo plus the fuel in deuterium: 409.
  8. Subtract the ships, the cargo, and the fuel. Add the rows with
     `arrives_at = now + flight time` and `returns_at = arrives_at + flight time`.

  Each 409 has a different `detail`, and nothing changes. A fleet without
  ships gives 422. There is no recall.
- **The preview** (`preview_fleet`) returns the distance, the flight time, the
  fuel, and the cargo capacity of a fleet. It changes nothing, and it does not
  check the target or the ships. The frontend uses it, so the formulas are
  only in the backend.
- **Completion on read.** An arrival is due at `arrives_at`, and a return at
  `returns_at`. Each read of a vault, the buildings, the shipyard, the
  research, or the fleets, and each start, first completes the due events:
  1. Find the players whose vaults change: the player, and the owner of the
     target of each due arrival of the player.
  2. Take the locks of all vaults of these players at the start, in the
     order of the planet ID. This order prevents a deadlock.
  3. Read the fleets again after the locks.
  4. Complete all due events of these players in the order of their time:
     building upgrades (ADR 0114), research (ADR 0117), arrivals, and
     returns.
  5. An arrival stores the amounts of the target up to `arrives_at`, adds
     the cargo, and sets `delivered`. The cargo can go above the capacity.
     Then the amount does not grow (ADR 0113).
  6. A return adds the ships to the start planet, and deletes the rows.

  The player that reads completes each due arrival on its planets, also the
  arrivals of other players. Only the owner of a fleet completes its return.
  `delivered` makes sure that each cargo goes into the vault exactly once.
- **The answer.** `FleetOverview` has the fleets of the player, the incoming
  fleets, and `max_fleets`. An incoming fleet is outbound to a planet of the
  player, from another player. It shows the username of the sender, the start,
  the target, and the arrival time, but no ships and no cargo.

## Consequences

- `list_fleets`, `send_fleet`, and `preview_fleet` are new and `x-planned`.
  The other operations keep their schemas. The cleanup removes the flags
  (done after #93 and #94).
- The values of `read_vault` and `read_shipyard` now depend on the fleets.
  The backend issue covers this.
- Fleets are in the planets module, because they change the vaults and the
  ships.
- The new schemas are exported in `frontend/src/lib/api.ts` (lesson 17).
