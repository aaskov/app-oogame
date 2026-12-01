from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.orm.base import Base
from app.shared.orm.ships import SHIP_KINDS

# The missions that exist today (docs/adr/0119). A new mission needs a
# migration that changes the check constraint.
MISSIONS = ("transport",)

_MISSIONS = ", ".join(f"'{mission}'" for mission in MISSIONS)
_KINDS = ", ".join(f"'{kind}'" for kind in SHIP_KINDS)


class FleetRow(Base):
    """One fleet in flight (docs/adr/0119). The row is deleted when it is back."""

    __tablename__ = "fleets"
    __table_args__ = (
        CheckConstraint(f"mission IN ({_MISSIONS})", name="known_mission"),
        CheckConstraint("metal >= 0", name="metal_not_negative"),
        CheckConstraint("crystal >= 0", name="crystal_not_negative"),
        CheckConstraint("deuterium >= 0", name="deuterium_not_negative"),
        CheckConstraint("start_planet_id <> target_planet_id", name="target_not_start"),
        CheckConstraint("arrives_at > departs_at", name="arrives_after_departs"),
        CheckConstraint("returns_at > arrives_at", name="returns_after_arrives"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    mission: Mapped[str] = mapped_column(String(40))
    # The ships go back to this planet at returns_at.
    start_planet_id: Mapped[UUID] = mapped_column(ForeignKey("planets.id", ondelete="CASCADE"))
    target_planet_id: Mapped[UUID] = mapped_column(
        ForeignKey("planets.id", ondelete="CASCADE"), index=True
    )
    # The cargo. It goes into the target vault at arrives_at.
    metal: Mapped[int] = mapped_column(BigInteger)
    crystal: Mapped[int] = mapped_column(BigInteger)
    deuterium: Mapped[int] = mapped_column(BigInteger)
    # True when the cargo is in the target vault. Then the fleet flies back.
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    departs_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    arrives_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    returns_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FleetShipRow(Base):
    """The number of ships of one kind in one fleet. No row means 0."""

    __tablename__ = "fleet_ships"
    __table_args__ = (
        CheckConstraint(f"kind IN ({_KINDS})", name="known_kind"),
        CheckConstraint("count >= 1", name="count_positive"),
    )

    fleet_id: Mapped[UUID] = mapped_column(
        ForeignKey("fleets.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(40), primary_key=True)
    count: Mapped[int] = mapped_column(Integer)
