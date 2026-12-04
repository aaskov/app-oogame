"""Two players' fleets complete exactly once, and never deadlock (docs/adr/0119).

The same set-up as test_planets_building_upgrade_race.py: two real database
connections race for the same rows, so these tests commit their own rows and
clean them up themselves. A short, test-only delay right after a fleet vault
lock is taken widens the window, so one request really waits for the lock of
the other.
"""

import threading
import time
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.main import create_app
from app.modules.auth.public_api import get_current_user_id
from app.modules.planets._internal.dependencies import get_current_time
from app.modules.planets._internal.models import StoredVault
from app.modules.planets._internal.repository import PlanetRepository
from app.shared.db import get_engine, get_session
from app.shared.orm.fleets import FleetRow, FleetShipRow
from app.shared.orm.planets import PlanetRow
from app.shared.orm.research import ResearchRow, TechnologyRow
from app.shared.orm.users import UserRow
from app.shared.orm.vaults import VaultRow

BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)


def patch_lock_with_delay(monkeypatch: pytest.MonkeyPatch, seconds: float = 0.2) -> None:
    original = PlanetRepository.lock_vault_by_planet_id

    def lock_and_hold(self: PlanetRepository, planet_id: UUID) -> StoredVault | None:
        row = original(self, planet_id)
        time.sleep(seconds)
        return row

    monkeypatch.setattr(PlanetRepository, "lock_vault_by_planet_id", lock_and_hold)


def make_user(session: Session) -> UUID:
    user_id = uuid4()
    session.add(
        UserRow(
            id=user_id,
            email=f"{uuid4()}@example.com",
            username=uuid4().hex[:20],
            password_hash="x",
        )
    )
    session.flush()
    return user_id


def make_planet(session: Session, user_id: UUID) -> UUID:
    planet_id = uuid4()
    session.add(
        PlanetRow(
            id=planet_id,
            user_id=user_id,
            name="Homeworld",
            is_home=True,
            galaxy=1,
            # A system outside the universe of the settings, so the
            # coordinates cannot collide with another test (docs/adr/0118).
            system=1000 + uuid4().int % 1_000_000,
            position=1,
        )
    )
    session.flush()
    session.add(
        VaultRow(planet_id=planet_id, metal=0, crystal=0, deuterium=0, updated_at=BASE_TIME)
    )
    return planet_id


def make_fleet(
    session: Session,
    *,
    user_id: UUID,
    start_planet_id: UUID,
    target_planet_id: UUID,
    metal: int,
    arrives_at: datetime,
) -> UUID:
    fleet_id = uuid4()
    session.add(
        FleetRow(
            id=fleet_id,
            user_id=user_id,
            mission="transport",
            start_planet_id=start_planet_id,
            target_planet_id=target_planet_id,
            metal=metal,
            crystal=0,
            deuterium=0,
            delivered=False,
            departs_at=arrives_at - timedelta(seconds=100),
            arrives_at=arrives_at,
            returns_at=arrives_at + timedelta(hours=1),
        )
    )
    session.add(FleetShipRow(fleet_id=fleet_id, kind="small_cargo", count=1))
    return fleet_id


def session_dependency_for(engine: Engine) -> Callable[[], Iterator[Session]]:
    # A real generator function (not a lambda wrapping one), so FastAPI
    # recognizes it as a yield-dependency and gives the test the yielded
    # Session instead of the generator object itself.
    def session_per_request() -> Iterator[Session]:
        with Session(engine) as session:
            yield session

    return session_per_request


def app_for(engine: Engine, when: datetime, user_id: UUID) -> FastAPI:
    """A fresh app bound to the engine, acting as the given user at the given time.

    Build it in the main thread, before the threads start. FastAPI builds the
    state of each route lazily, at the first request, and that build is not
    thread-safe (warnings.catch_warnings). A request to an unknown path makes
    the router build each route here, so the threads only use them.

    Each thread gets its own app and dependency_overrides dict, so threads
    never mutate shared state concurrently.
    """
    app = create_app()
    app.dependency_overrides[get_session] = session_dependency_for(engine)
    app.dependency_overrides[get_current_time] = lambda: when
    app.dependency_overrides[get_current_user_id] = lambda: user_id
    with TestClient(app) as client:
        client.get("/warm-up-each-route")
    return app


def test_two_reads_after_an_arrival_add_the_cargo_exactly_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    patch_lock_with_delay(monkeypatch)
    engine = get_engine()

    setup = Session(engine)
    try:
        sender_id = make_user(setup)
        target_id = make_user(setup)
        start_planet_id = make_planet(setup, sender_id)
        target_planet_id = make_planet(setup, target_id)
        make_fleet(
            setup,
            user_id=sender_id,
            start_planet_id=start_planet_id,
            target_planet_id=target_planet_id,
            metal=1000,
            arrives_at=BASE_TIME - timedelta(seconds=10),
        )
        setup.commit()
    finally:
        setup.close()

    statuses: list[int] = []
    barrier = threading.Barrier(2)

    def read_as(app: FastAPI, planet_id: UUID) -> None:
        barrier.wait()
        with TestClient(app) as client:
            response = client.get(f"/planets/{planet_id}/vault")
        statuses.append(response.status_code)

    threads = [
        threading.Thread(
            target=read_as, args=(app_for(engine, BASE_TIME, sender_id), start_planet_id)
        ),
        threading.Thread(
            target=read_as, args=(app_for(engine, BASE_TIME, target_id), target_planet_id)
        ),
    ]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        assert statuses == [200, 200]

        check = Session(engine)
        try:
            vault = check.get(VaultRow, target_planet_id)
            assert vault is not None
            assert vault.metal == 1000
            fleet = (
                check.query(FleetRow).filter(FleetRow.target_planet_id == target_planet_id).one()
            )
            assert fleet.delivered is True
            assert fleet.metal == 0
        finally:
            check.close()
    finally:
        cleanup = Session(engine)
        try:
            cleanup.execute(
                delete(PlanetRow).where(PlanetRow.id.in_([start_planet_id, target_planet_id]))
            )
            cleanup.execute(delete(UserRow).where(UserRow.id.in_([sender_id, target_id])))
            cleanup.commit()
        finally:
            cleanup.close()


def test_two_players_sending_to_each_other_do_not_deadlock_and_each_cargo_arrives_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    patch_lock_with_delay(monkeypatch)
    engine = get_engine()

    setup = Session(engine)
    try:
        user_a = make_user(setup)
        user_b = make_user(setup)
        planet_a = make_planet(setup, user_a)
        planet_b = make_planet(setup, user_b)
        make_fleet(
            setup,
            user_id=user_a,
            start_planet_id=planet_a,
            target_planet_id=planet_b,
            metal=1000,
            arrives_at=BASE_TIME - timedelta(seconds=10),
        )
        make_fleet(
            setup,
            user_id=user_b,
            start_planet_id=planet_b,
            target_planet_id=planet_a,
            metal=2000,
            arrives_at=BASE_TIME - timedelta(seconds=10),
        )
        setup.commit()
    finally:
        setup.close()

    statuses: list[int] = []
    barrier = threading.Barrier(2)

    def read_as(app: FastAPI, planet_id: UUID) -> None:
        barrier.wait()
        with TestClient(app) as client:
            response = client.get(f"/planets/{planet_id}/vault")
        statuses.append(response.status_code)

    threads = [
        threading.Thread(target=read_as, args=(app_for(engine, BASE_TIME, user_a), planet_a)),
        threading.Thread(target=read_as, args=(app_for(engine, BASE_TIME, user_b), planet_b)),
    ]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=10)
        assert all(not thread.is_alive() for thread in threads), (
            "a thread is still blocked: deadlock"
        )

        assert statuses == [200, 200]

        check = Session(engine)
        try:
            vault_a = check.get(VaultRow, planet_a)
            vault_b = check.get(VaultRow, planet_b)
            assert vault_a is not None
            assert vault_b is not None
            assert vault_a.metal == 2000
            assert vault_b.metal == 1000
            fleets = (
                check.query(FleetRow)
                .filter(FleetRow.start_planet_id.in_([planet_a, planet_b]))
                .all()
            )
            assert all(fleet.delivered for fleet in fleets)
            assert all(fleet.metal == 0 for fleet in fleets)
        finally:
            check.close()
    finally:
        cleanup = Session(engine)
        try:
            cleanup.execute(delete(PlanetRow).where(PlanetRow.id.in_([planet_a, planet_b])))
            cleanup.execute(delete(UserRow).where(UserRow.id.in_([user_a, user_b])))
            cleanup.commit()
        finally:
            cleanup.close()


def test_a_due_arrival_and_a_due_research_read_at_the_same_time_each_complete_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A read of the sender and a read of the target owner race, with a due
    arrival on the target's planet and a due research of the target owner.
    Neither read must deadlock, the technology level must rise exactly once,
    and the cargo must arrive exactly once (docs/adr/0119 step 4, issue #96).
    """
    patch_lock_with_delay(monkeypatch)
    engine = get_engine()

    setup = Session(engine)
    try:
        sender_id = make_user(setup)
        target_id = make_user(setup)
        start_planet_id = make_planet(setup, sender_id)
        target_planet_id = make_planet(setup, target_id)
        make_fleet(
            setup,
            user_id=sender_id,
            start_planet_id=start_planet_id,
            target_planet_id=target_planet_id,
            metal=1000,
            arrives_at=BASE_TIME - timedelta(seconds=10),
        )
        setup.add(
            ResearchRow(
                user_id=target_id,
                kind="energy_technology",
                planet_id=target_planet_id,
                finishes_at=BASE_TIME - timedelta(seconds=10),
            )
        )
        setup.commit()
    finally:
        setup.close()

    statuses: list[int] = []
    barrier = threading.Barrier(2)

    def read_as(app: FastAPI, planet_id: UUID) -> None:
        barrier.wait()
        with TestClient(app) as client:
            response = client.get(f"/planets/{planet_id}/vault")
        statuses.append(response.status_code)

    threads = [
        threading.Thread(
            target=read_as, args=(app_for(engine, BASE_TIME, sender_id), start_planet_id)
        ),
        threading.Thread(
            target=read_as, args=(app_for(engine, BASE_TIME, target_id), target_planet_id)
        ),
    ]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=10)
        assert all(not thread.is_alive() for thread in threads), (
            "a thread is still blocked: deadlock"
        )

        assert statuses == [200, 200]

        check = Session(engine)
        try:
            vault = check.get(VaultRow, target_planet_id)
            assert vault is not None
            assert vault.metal == 1000
            fleet = (
                check.query(FleetRow).filter(FleetRow.target_planet_id == target_planet_id).one()
            )
            assert fleet.delivered is True
            assert fleet.metal == 0
            technology = check.get(TechnologyRow, (target_id, "energy_technology"))
            assert technology is not None
            assert technology.level == 1
            assert check.get(ResearchRow, target_id) is None
        finally:
            check.close()
    finally:
        cleanup = Session(engine)
        try:
            cleanup.execute(delete(ResearchRow).where(ResearchRow.user_id == target_id))
            cleanup.execute(delete(TechnologyRow).where(TechnologyRow.user_id == target_id))
            cleanup.execute(
                delete(PlanetRow).where(PlanetRow.id.in_([start_planet_id, target_planet_id]))
            )
            cleanup.execute(delete(UserRow).where(UserRow.id.in_([sender_id, target_id])))
            cleanup.commit()
        finally:
            cleanup.close()
