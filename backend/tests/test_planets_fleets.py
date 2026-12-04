"""Fleets: transport to a planet, fuel, three fleets, completed on read (docs/adr/0119)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.auth.public_api import get_current_user_id
from app.shared.orm.fleets import FleetRow
from app.shared.orm.planets import PlanetRow
from app.shared.orm.research import ResearchRow, TechnologyRow
from app.shared.orm.ships import ShipRow
from app.shared.orm.users import UserRow
from app.shared.orm.vaults import VaultRow
from tests.test_planets import (
    NOT_FOUND,
    new_client,
    register_and_login,
    set_building_level,
    set_clock,
    set_game_speed,
)
from tests.test_planets_storage import set_vault

BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)
UNKNOWN_PLANET = "00000000-0000-0000-0000-000000000000"
FULL_VAULT = {"metal": 100_000, "crystal": 100_000, "deuterium": 100_000}

NO_PLANET_AT_TARGET = "No planet is at the target coordinates"
TARGET_IS_START = "The target is the start planet"
MAX_FLEETS = "The player already has the maximum of fleets"
TOO_FEW_SHIPS = "The planet has too few ships"
CARGO_TOO_BIG = "The cargo is larger than the cargo capacity"
NOT_ENOUGH = "Not enough resources for the cargo and the fuel"


def home_planet_at(
    client: TestClient, session: Session, email: str, galaxy: int, system: int, position: int
) -> UUID:
    register_and_login(client, email)
    [planet] = client.get("/planets").json()
    planet_id = UUID(planet["id"])
    session.execute(
        update(PlanetRow)
        .where(PlanetRow.id == planet_id)
        .values(galaxy=galaxy, system=system, position=position)
    )
    session.commit()
    return planet_id


def other_planet_at(
    session: Session, galaxy: int, system: int, position: int, *, name: str = "Colony"
) -> tuple[UUID, UUID]:
    user = UserRow(email=f"{uuid4()}@example.com", username=uuid4().hex[:20], password_hash="x")
    session.add(user)
    session.flush()
    planet = PlanetRow(
        user_id=user.id, name=name, is_home=True, galaxy=galaxy, system=system, position=position
    )
    session.add(planet)
    session.flush()
    session.add(
        VaultRow(planet_id=planet.id, metal=0, crystal=0, deuterium=0, updated_at=BASE_TIME)
    )
    session.commit()
    return planet.id, user.id


def set_ships(session: Session, planet_id: UUID, kind: str, count: int) -> None:
    session.add(ShipRow(planet_id=planet_id, kind=kind, count=count))
    session.commit()


def ship_count(session: Session, planet_id: UUID, kind: str) -> int:
    session.expire_all()
    row = session.get(ShipRow, (planet_id, kind))
    return row.count if row else 0


def vault_of(session: Session, planet_id: UUID) -> VaultRow:
    session.expire_all()
    row = session.get(VaultRow, planet_id)
    assert row is not None
    return row


def user_id_of_planet(session: Session, planet_id: UUID) -> UUID:
    return session.scalars(select(PlanetRow.user_id).where(PlanetRow.id == planet_id)).one()


def fleet_rows(session: Session, user_id: UUID) -> int:
    session.expire_all()
    rows = select(func.count()).select_from(FleetRow).where(FleetRow.user_id == user_id)
    return session.scalar(rows) or 0


def start(session: Session) -> tuple[FastAPI, TestClient, UUID]:
    """Ada's home planet at (1, 5, 5), shipyard level 1, 5 small cargos and 5
    light fighters, and a full vault, stored at BASE_TIME."""
    app, client = new_client(session)
    planet_id = home_planet_at(client, session, "ada@example.com", 1, 5, 5)
    set_building_level(session, planet_id, "shipyard", 1)
    set_ships(session, planet_id, "small_cargo", 5)
    set_ships(session, planet_id, "light_fighter", 5)
    set_vault(session, planet_id, updated_at=BASE_TIME, **FULL_VAULT)
    set_clock(app, BASE_TIME)
    return app, client, planet_id


def as_user(session: Session, user_id: UUID, when: datetime) -> tuple[FastAPI, TestClient]:
    """A second app and client, acting as a different logged-in user."""
    app, client = new_client(session)
    set_clock(app, when)
    app.dependency_overrides[get_current_user_id] = lambda: user_id
    return app, client


def preview(
    client: TestClient,
    planet_id: UUID | str,
    galaxy: int,
    system: int,
    position: int,
    *,
    small_cargo: int = 0,
    light_fighter: int = 0,
) -> Response:
    params: dict[str, int] = {"galaxy": galaxy, "system": system, "position": position}
    if small_cargo:
        params["small_cargo"] = small_cargo
    if light_fighter:
        params["light_fighter"] = light_fighter
    return client.get(f"/planets/{planet_id}/fleets/preview", params=params)


def send(
    client: TestClient,
    planet_id: UUID | str,
    galaxy: int,
    system: int,
    position: int,
    *,
    small_cargo: int = 0,
    light_fighter: int = 0,
    metal: int = 0,
    crystal: int = 0,
    deuterium: int = 0,
) -> Response:
    return client.post(
        f"/planets/{planet_id}/fleets",
        json={
            "target": {"galaxy": galaxy, "system": system, "position": position},
            "ships": {"small_cargo": small_cargo, "light_fighter": light_fighter},
            "cargo": {"metal": metal, "crystal": crystal, "deuterium": deuterium},
        },
    )


def iso(when: datetime) -> str:
    return when.isoformat().replace("+00:00", "Z")


# --- GET /planets/{planet_id}/fleets/preview ---------------------------------


def test_preview_fleet_one_small_cargo_to_the_next_position(session: Session) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 1, 5, 6, small_cargo=1)

    assert response.status_code == 200
    assert response.json() == {
        "distance": 1005,
        "flight_seconds": 4972,
        "fuel": 4,
        "cargo_capacity": 5000,
    }


def test_preview_fleet_distance_for_another_system(session: Session) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 1, 9, 5, small_cargo=1)

    assert response.status_code == 200
    body = response.json()
    assert body["distance"] == 3080
    assert body["flight_seconds"] == 8696


def test_preview_fleet_distance_for_another_galaxy(session: Session) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 4, 5, 5, small_cargo=1)

    assert response.status_code == 200
    body = response.json()
    assert body["distance"] == 60000
    assert body["flight_seconds"] == 38350


def test_preview_fleet_a_small_cargo_and_a_light_fighter_uses_speed_5000(
    session: Session,
) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 1, 5, 6, small_cargo=1, light_fighter=1)

    assert response.status_code == 200
    body = response.json()
    # Same flight time as a lone small cargo: the slower ship sets the speed.
    assert body["flight_seconds"] == 4972
    assert body["fuel"] == 8
    assert body["cargo_capacity"] == 5050


def test_preview_fleet_game_speed_10_divides_the_flight_time(session: Session) -> None:
    app, client, planet_id = start(session)
    set_game_speed(app, 10)

    response = preview(client, planet_id, 1, 5, 6, small_cargo=1)

    assert response.json()["flight_seconds"] == 497


def test_preview_fleet_returns_422_without_any_ships(session: Session) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 1, 5, 6)

    assert response.status_code == 422


def test_preview_fleet_returns_404_for_an_unknown_planet(session: Session) -> None:
    _app, client, _planet_id = start(session)

    response = preview(client, UNKNOWN_PLANET, 1, 5, 6, small_cargo=1)

    assert response.status_code == 404
    assert response.json()["detail"] == NOT_FOUND


def test_preview_fleet_does_not_require_a_planet_at_the_target(session: Session) -> None:
    _app, client, planet_id = start(session)

    response = preview(client, planet_id, 9, 9, 9, small_cargo=1)

    assert response.status_code == 200


def test_preview_fleet_changes_nothing(session: Session) -> None:
    _app, client, planet_id = start(session)
    before = client.get(f"/planets/{planet_id}/vault").json()

    preview(client, planet_id, 1, 5, 6, small_cargo=1)

    after = client.get(f"/planets/{planet_id}/vault").json()
    assert before["metal"] == after["metal"]
    assert fleet_rows(session, user_id_of_planet(session, planet_id)) == 0


# --- POST /planets/{planet_id}/fleets: the happy path ------------------------


def test_send_fleet_returns_the_outbound_fleet_and_debits_the_vault(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)

    response = send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000, crystal=500)

    assert response.status_code == 200
    body = response.json()
    fleet = body["fleet"]
    assert fleet["mission"] == "transport"
    assert fleet["start"] == {"galaxy": 1, "system": 5, "position": 5}
    assert fleet["target"] == {"galaxy": 1, "system": 5, "position": 6}
    assert fleet["target_name"] == "Colony"
    assert fleet["ships"] == {"small_cargo": 1, "light_fighter": 0}
    assert fleet["cargo"] == {"metal": 1000, "crystal": 500, "deuterium": 0}
    assert fleet["phase"] == "outbound"
    assert fleet["departs_at"] == iso(BASE_TIME)
    assert fleet["arrives_at"] == iso(BASE_TIME + timedelta(seconds=4972))
    assert fleet["returns_at"] == iso(BASE_TIME + timedelta(seconds=2 * 4972))

    vault = body["vault"]
    # Fuel for one small cargo at distance 1005 is 4.
    assert vault["metal"] == 100_000 - 1000
    assert vault["crystal"] == 100_000 - 500
    assert vault["deuterium"] == 100_000 - 4

    assert ship_count(session, planet_id, "small_cargo") == 4
    assert fleet_rows(session, user_id_of_planet(session, planet_id)) == 1


def test_send_fleet_subtracts_only_the_ships_that_are_sent(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)

    send(client, planet_id, 1, 5, 6, small_cargo=2)

    assert ship_count(session, planet_id, "small_cargo") == 3
    assert ship_count(session, planet_id, "light_fighter") == 5


# --- POST /planets/{planet_id}/fleets: validation and errors -----------------


def test_send_fleet_returns_422_without_any_ships(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)

    response = send(client, planet_id, 1, 5, 6)

    assert response.status_code == 422
    assert fleet_rows(session, user_id_of_planet(session, planet_id)) == 0


def test_send_fleet_by_another_user_returns_404_and_changes_nothing(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)
    unknown = send(client, UNKNOWN_PLANET, 1, 5, 6, small_cargo=1)
    vault_before = client.get(f"/planets/{planet_id}/vault").json()

    register_and_login(client, "eve@example.com")
    other_users = send(client, planet_id, 1, 5, 6, small_cargo=1)

    assert other_users.status_code == 404
    assert other_users.json() == unknown.json()

    register_and_login(client, "ada@example.com")
    assert client.get(f"/planets/{planet_id}/vault").json() == vault_before


def test_send_fleet_409_reasons_have_six_different_details_and_change_nothing(
    session: Session,
) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)

    # 1. No planet at the target.
    no_target = send(client, planet_id, 9, 9, 9, small_cargo=1)
    # 2. The target is the start planet.
    is_self = send(client, planet_id, 1, 5, 5, small_cargo=1)
    # 3. Too few ships.
    too_few = send(client, planet_id, 1, 5, 6, small_cargo=100)
    # 4. The cargo is larger than the cargo capacity (one small cargo carries 5000).
    too_much_cargo = send(client, planet_id, 1, 5, 6, small_cargo=1, metal=5001)

    # 5. The vault has too little for the cargo and the fuel.
    set_vault(session, planet_id, metal=100, crystal=0, deuterium=0, updated_at=BASE_TIME)
    too_poor = send(client, planet_id, 1, 5, 6, small_cargo=1, metal=100)
    set_vault(session, planet_id, updated_at=BASE_TIME, **FULL_VAULT)

    # 6. The maximum of fleets (default max_fleets is 3).
    for _ in range(3):
        assert send(client, planet_id, 1, 5, 6, small_cargo=1).status_code == 200
    too_many = send(client, planet_id, 1, 5, 6, small_cargo=1)

    responses = (no_target, is_self, too_few, too_much_cargo, too_poor, too_many)
    assert [r.status_code for r in responses] == [409] * 6
    assert {r.json()["detail"] for r in responses} == {
        NO_PLANET_AT_TARGET,
        TARGET_IS_START,
        TOO_FEW_SHIPS,
        CARGO_TOO_BIG,
        NOT_ENOUGH,
        MAX_FLEETS,
    }
    assert fleet_rows(session, user_id_of_planet(session, planet_id)) == 3


def test_send_fleet_409_max_fleets_changes_nothing(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)
    for _ in range(3):
        assert send(client, planet_id, 1, 5, 6, small_cargo=1).status_code == 200
    vault_before = client.get(f"/planets/{planet_id}/vault").json()
    ships_before = client.get(f"/planets/{planet_id}/ships").json()

    response = send(client, planet_id, 1, 5, 6, small_cargo=1)

    assert response.status_code == 409
    assert response.json()["detail"] == MAX_FLEETS
    assert client.get(f"/planets/{planet_id}/vault").json() == vault_before
    assert client.get(f"/planets/{planet_id}/ships").json() == ships_before


# --- GET /fleets --------------------------------------------------------------


def test_list_fleets_returns_max_fleets(session: Session) -> None:
    _app, client, _planet_id = start(session)

    body = client.get("/fleets").json()

    assert body == {"fleets": [], "incoming": [], "max_fleets": 3}


def test_list_fleets_sorted_by_the_next_event_time(session: Session) -> None:
    _app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6, name="Near")
    other_planet_at(session, 1, 9, 5, name="Far")
    # The farther target (another system) arrives later.
    send(client, planet_id, 1, 9, 5, small_cargo=1)
    send(client, planet_id, 1, 5, 6, small_cargo=1)

    body = client.get("/fleets").json()

    assert [f["target_name"] for f in body["fleets"]] == ["Near", "Far"]


def test_list_fleets_incoming_has_no_ships_or_cargo(session: Session) -> None:
    _app, client, planet_id = start(session)
    _target_id, bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=100)

    _app2, client2 = as_user(session, bob_id, BASE_TIME)
    incoming_body = client2.get("/fleets").json()

    assert len(incoming_body["incoming"]) == 1
    incoming = incoming_body["incoming"][0]
    assert set(incoming) == {"id", "mission", "username", "start", "target", "arrives_at"}
    assert incoming["username"] == "ada"
    assert incoming["start"] == {"galaxy": 1, "system": 5, "position": 5}
    assert incoming["target"] == {"galaxy": 1, "system": 5, "position": 6}


def test_list_fleets_incoming_disappears_after_the_arrival(session: Session) -> None:
    app, client, planet_id = start(session)
    _target_id, bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=100)

    set_clock(app, BASE_TIME + timedelta(seconds=4972))
    _app2, client2 = as_user(session, bob_id, BASE_TIME + timedelta(seconds=4972))
    body = client2.get("/fleets").json()

    assert body["incoming"] == []


# --- Completion on read: arrivals and returns ---------------------------------


def test_target_vault_has_no_cargo_before_arrival_and_has_it_at_arrival(session: Session) -> None:
    app, client, planet_id = start(session)
    target_id, _bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000)

    set_clock(app, BASE_TIME + timedelta(seconds=4971))
    client.get(f"/planets/{planet_id}/vault")
    assert vault_of(session, target_id).metal == 0

    set_clock(app, BASE_TIME + timedelta(seconds=4972))
    client.get(f"/planets/{planet_id}/vault")
    # 1000 cargo plus the target's own base income of 30/hour for the flight time.
    assert vault_of(session, target_id).metal == 1041


def test_cargo_above_the_capacity_stays_and_does_not_grow(session: Session) -> None:
    app, client, planet_id = start(session)
    target_id, _bob_id = other_planet_at(session, 1, 5, 6)
    # Storage level 0 caps metal at 10000. 3 small cargos carry up to 15000,
    # so 10999 fits the fleet but, with the target's own base income added
    # before the cargo, still lands above the target's capacity.
    send(client, planet_id, 1, 5, 6, small_cargo=3, metal=10999)

    set_clock(app, BASE_TIME + timedelta(seconds=4972))
    client.get(f"/planets/{planet_id}/vault")
    assert vault_of(session, target_id).metal == 11040

    set_clock(app, BASE_TIME + timedelta(seconds=4972 + 3600))
    client.get(f"/planets/{planet_id}/vault")
    # Already above capacity, so it does not grow further (docs/adr/0113).
    assert vault_of(session, target_id).metal == 11040


def test_ships_are_back_on_the_start_planet_at_returns_at_and_not_before(
    session: Session,
) -> None:
    app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1)
    assert ship_count(session, planet_id, "small_cargo") == 4

    set_clock(app, BASE_TIME + timedelta(seconds=2 * 4972 - 1))
    client.get(f"/planets/{planet_id}/vault")
    assert ship_count(session, planet_id, "small_cargo") == 4

    set_clock(app, BASE_TIME + timedelta(seconds=2 * 4972))
    client.get(f"/planets/{planet_id}/vault")
    assert ship_count(session, planet_id, "small_cargo") == 5
    assert fleet_rows(session, user_id_of_planet(session, planet_id)) == 0


def test_fleet_phase_is_returning_with_zero_cargo_after_the_arrival(session: Session) -> None:
    app, client, planet_id = start(session)
    other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000)

    set_clock(app, BASE_TIME + timedelta(seconds=4972))
    body = client.get("/fleets").json()

    [fleet] = body["fleets"]
    assert fleet["phase"] == "returning"
    assert fleet["cargo"] == {"metal": 0, "crystal": 0, "deuterium": 0}


def test_due_arrival_is_completed_by_a_read_of_the_sender(session: Session) -> None:
    app, client, planet_id = start(session)
    target_id, _bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000)

    set_clock(app, BASE_TIME + timedelta(seconds=4972))
    client.get(f"/planets/{planet_id}/vault")

    assert vault_of(session, target_id).metal == 1041


def test_due_arrival_is_completed_by_a_read_of_the_target_owner(session: Session) -> None:
    _app, client, planet_id = start(session)
    target_id, bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000)

    _app2, client2 = as_user(session, bob_id, BASE_TIME + timedelta(seconds=4972))
    client2.get(f"/planets/{target_id}/vault")

    assert vault_of(session, target_id).metal == 1041


def test_only_the_sender_completes_the_return(session: Session) -> None:
    app, client, planet_id = start(session)
    target_id, bob_id = other_planet_at(session, 1, 5, 6)
    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=1000)

    _app2, client2 = as_user(session, bob_id, BASE_TIME + timedelta(seconds=2 * 4972))
    client2.get(f"/planets/{target_id}/vault")

    # Bob's read completed the arrival, but cannot complete Ada's return:
    # only Ada reading does that.
    assert ship_count(session, planet_id, "small_cargo") == 4

    set_clock(app, BASE_TIME + timedelta(seconds=2 * 4972))
    client.get(f"/planets/{planet_id}/vault")
    assert ship_count(session, planet_id, "small_cargo") == 5


# --- Completion on read: research and fleets in one ordered pass (issue #96) --


def technology_level(session: Session, user_id: UUID, kind: str) -> int:
    session.expire_all()
    row = session.get(TechnologyRow, (user_id, kind))
    return row.level if row else 0


def research_is_running(session: Session, user_id: UUID) -> bool:
    session.expire_all()
    return session.get(ResearchRow, user_id) is not None


def set_due_research(
    session: Session, user_id: UUID, planet_id: UUID, kind: str, finishes_at: datetime
) -> None:
    session.add(
        ResearchRow(user_id=user_id, kind=kind, planet_id=planet_id, finishes_at=finishes_at)
    )
    session.commit()


def test_a_read_of_the_sender_completes_the_target_owners_research_before_the_arrival(
    session: Session,
) -> None:
    """The example of issue #96: Bob finishes energy technology at 10:00, and
    Ada's cargo arrives on Bob's planet at 11:00. Ada reads first. Bob's
    vault must use the new energy technology level for the hour from 10:00
    to 11:00, and Bob's research must be completed (not left due) by Ada's
    read, because the research of a target owner is never completed before
    an arrival otherwise.
    """
    app, client, planet_id = start(session)
    target_id, bob_id = other_planet_at(session, 1, 5, 6)
    # Solar plant 1 makes 22 energy at E=0 and 24 at E=1. Metal mine 2 uses
    # 24: factor 22/24 before the research, 1 after it (docs/adr/0117).
    set_building_level(session, target_id, "solar_plant", 1)
    set_building_level(session, target_id, "metal_mine", 2)
    arrives_at = BASE_TIME + timedelta(seconds=4972)
    research_finishes_at = arrives_at - timedelta(hours=1)
    set_due_research(session, bob_id, target_id, "energy_technology", research_finishes_at)

    send(client, planet_id, 1, 5, 6, small_cargo=1, metal=100)
    set_clock(app, arrives_at)
    client.get(f"/planets/{planet_id}/vault")

    # floor(30 * 2 * 1.1^2 * 22/24) = 66, so 30 + 66 = 96/hour before the
    # research, from BASE_TIME for 1372 seconds: floor(96 * 1372 / 3600) = 36.
    # Then 30 + 72 = 102/hour after it, for the remaining hour: 36 + 102 = 138.
    # Finally the cargo: 138 + 100 = 238.
    assert vault_of(session, target_id).metal == 238
    assert technology_level(session, bob_id, "energy_technology") == 1
    assert research_is_running(session, bob_id) is False


def test_an_arrival_stores_the_cargo_before_a_later_research_of_the_target_owner(
    session: Session,
) -> None:
    """An arrival at 10:00 and a research of the target owner that finishes
    at 11:00: the cargo is in the vault at 10:00, before the research
    changes the production. The storage capacity (10000 at level 0) makes
    the order observable: if the cargo were folded in after the 10:00-11:00
    production were computed, that hour would still show growth.
    """
    _app, client, planet_id = start(session)
    target_id, bob_id = other_planet_at(session, 1, 5, 6)
    set_building_level(session, target_id, "solar_plant", 1)
    set_building_level(session, target_id, "metal_mine", 2)
    arrives_at = BASE_TIME + timedelta(seconds=4972)
    research_finishes_at = arrives_at + timedelta(hours=1)
    set_due_research(session, bob_id, target_id, "energy_technology", research_finishes_at)

    send(client, planet_id, 1, 5, 6, small_cargo=3, metal=9900)

    _app2, client2 = as_user(session, bob_id, research_finishes_at)
    client2.get(f"/planets/{target_id}/vault")

    # Before the cargo: floor(96 * 4972 / 3600) = 132. The cargo (9900) lands
    # on top, uncapped: 132 + 9900 = 10032, above the capacity of 10000. The
    # research then raises the level, but the vault is already at capacity,
    # so the hour from the arrival to the research adds nothing.
    assert vault_of(session, target_id).metal == 10032
    assert technology_level(session, bob_id, "energy_technology") == 1
    assert research_is_running(session, bob_id) is False
