"""The SQLAlchemy table definitions (docs/adr/0104). Architect-owned (CODEOWNERS).

Repositories read and write these classes. A change here needs a new Alembic
migration in backend/migrations/.
"""

from app.shared.orm.base import Base
from app.shared.orm.buildings import BUILDING_KINDS, MINE_KINDS, STORAGE_KINDS, BuildingRow
from app.shared.orm.constructions import ConstructionRow
from app.shared.orm.fleets import MISSIONS, FleetRow, FleetShipRow
from app.shared.orm.planets import HOME_PLANET_NAME, POSITIONS_PER_SYSTEM, PlanetRow
from app.shared.orm.research import TECH_KINDS, ResearchRow, TechnologyRow
from app.shared.orm.ships import SHIP_KINDS, ShipOrderRow, ShipRow
from app.shared.orm.users import UserRow
from app.shared.orm.vaults import START_CRYSTAL, START_DEUTERIUM, START_METAL, VaultRow

__all__ = [
    "BUILDING_KINDS",
    "HOME_PLANET_NAME",
    "MINE_KINDS",
    "MISSIONS",
    "POSITIONS_PER_SYSTEM",
    "SHIP_KINDS",
    "START_CRYSTAL",
    "START_DEUTERIUM",
    "START_METAL",
    "STORAGE_KINDS",
    "TECH_KINDS",
    "Base",
    "BuildingRow",
    "ConstructionRow",
    "FleetRow",
    "FleetShipRow",
    "PlanetRow",
    "ResearchRow",
    "ShipOrderRow",
    "ShipRow",
    "TechnologyRow",
    "UserRow",
    "VaultRow",
]
