from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from pydantic.json_schema import SkipJsonSchema

MAX_AMOUNT = 9007199254740991  # 2^53 - 1, the largest integer JavaScript holds exactly.

Amount = Annotated[int, Field(ge=0, le=MAX_AMOUNT)]
Username = Annotated[
    str, StringConstraints(min_length=3, max_length=20, pattern=r"^[A-Za-z0-9_-]+$")
]
BuildingKind = Literal[
    "metal_mine",
    "crystal_mine",
    "deuterium_synthesizer",
    "solar_plant",
    "metal_storage",
    "crystal_storage",
    "deuterium_tank",
    "shipyard",
    "research_lab",
]
ShipKind = Literal["small_cargo", "light_fighter"]
TechKind = Literal["energy_technology", "plasma_technology"]
MissionKind = Literal["transport"]


class CoordinatesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    galaxy: int = Field(ge=1)
    system: int = Field(ge=1)
    position: int = Field(ge=1, le=15)


class PlanetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str = Field(max_length=40)
    coordinates: CoordinatesOut


class ResourcesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    metal: Amount
    crystal: Amount
    deuterium: Amount


class EnergyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    produced: int = Field(ge=0)
    used: int = Field(ge=0)


class VaultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    planet_id: UUID
    metal: Amount
    crystal: Amount
    deuterium: Amount
    production_per_hour: ResourcesOut
    energy: EnergyOut
    capacity: ResourcesOut
    calculated_at: datetime


class BuildingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: BuildingKind
    level: int = Field(ge=0)
    production_per_hour: Amount
    energy: EnergyOut
    upgrade_cost: ResourcesOut
    # Absent, not null, without a running upgrade (docs/adr/0110, docs/adr/0114).
    upgrade_finishes_at: datetime | SkipJsonSchema[None] = None


class BuildingUpgradeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    building: BuildingOut
    vault: VaultOut


class ShipOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: ShipKind
    count: int = Field(ge=0)
    cost: ResourcesOut
    build_seconds: int = Field(ge=1)


class ShipOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: ShipKind
    remaining: int = Field(ge=1)
    next_finishes_at: datetime
    finishes_at: datetime


class ShipyardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ships: list[ShipOut]
    # Absent, not null, without a running order (docs/adr/0110, docs/adr/0115).
    order: ShipOrderOut | SkipJsonSchema[None] = None


class ShipOrderRequest(BaseModel):
    count: int = Field(ge=1, le=1000)


class ShipOrderResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    shipyard: ShipyardOut
    vault: VaultOut


class TechnologyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: TechKind
    level: int = Field(ge=0)
    cost: ResourcesOut
    available: bool


class RunningResearchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: TechKind
    planet_id: UUID
    finishes_at: datetime


class ResearchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    technologies: list[TechnologyOut]
    # Absent, not null, without a running research (docs/adr/0110, docs/adr/0117).
    running: RunningResearchOut | SkipJsonSchema[None] = None


class ResearchStartOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    research: ResearchOut
    vault: VaultOut


class GalaxyPlanetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str = Field(max_length=40)
    username: Username


class GalaxyPositionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    position: int = Field(ge=1, le=15)
    # Absent, not null, without a planet at this position (docs/adr/0110, docs/adr/0118).
    planet: GalaxyPlanetOut | SkipJsonSchema[None] = None


class GalaxySystemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    galaxy: int = Field(ge=1)
    system: int = Field(ge=1)
    galaxies: int = Field(ge=1)
    systems_per_galaxy: int = Field(ge=1)
    positions: list[GalaxyPositionOut]


class FleetShipsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    small_cargo: int = Field(ge=0)
    light_fighter: int = Field(ge=0)


class FleetRequest(BaseModel):
    target: CoordinatesOut
    ships: FleetShipsOut
    cargo: ResourcesOut

    @model_validator(mode="after")
    def _check_has_ships(self) -> "FleetRequest":
        if self.ships.small_cargo + self.ships.light_fighter < 1:
            raise ValueError("A fleet needs at least one ship")
        return self


class FleetPreviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    distance: int = Field(ge=1)
    flight_seconds: int = Field(ge=1)
    fuel: int = Field(ge=2)
    cargo_capacity: int = Field(ge=0)


class FleetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    mission: MissionKind
    start: CoordinatesOut
    target: CoordinatesOut
    target_name: str = Field(max_length=40)
    ships: FleetShipsOut
    cargo: ResourcesOut
    phase: Literal["outbound", "returning"]
    departs_at: datetime
    arrives_at: datetime
    returns_at: datetime


class IncomingFleetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    mission: MissionKind
    username: Username
    start: CoordinatesOut
    target: CoordinatesOut
    arrives_at: datetime


class FleetOverviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    fleets: list[FleetOut]
    incoming: list[IncomingFleetOut]
    max_fleets: int = Field(ge=1)


class FleetSentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    fleet: FleetOut
    vault: VaultOut


class ErrorOut(BaseModel):
    detail: str
