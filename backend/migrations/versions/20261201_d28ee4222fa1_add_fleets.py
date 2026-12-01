"""add fleets

Revision ID: d28ee4222fa1
Revises: 0faa5d86af97
Create Date: 2026-12-01 13:53:12.147158
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'd28ee4222fa1'
down_revision: str | None = '0faa5d86af97'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # docs/adr/0119: the fleets in flight and their ships. No data to fill.
    op.create_table('fleets',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('mission', sa.String(length=40), nullable=False),
    sa.Column('start_planet_id', sa.Uuid(), nullable=False),
    sa.Column('target_planet_id', sa.Uuid(), nullable=False),
    sa.Column('metal', sa.BigInteger(), nullable=False),
    sa.Column('crystal', sa.BigInteger(), nullable=False),
    sa.Column('deuterium', sa.BigInteger(), nullable=False),
    sa.Column('delivered', sa.Boolean(), nullable=False),
    sa.Column('departs_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('arrives_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('returns_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint("mission IN ('transport')", name='known_mission'),
    sa.CheckConstraint('arrives_at > departs_at', name='arrives_after_departs'),
    sa.CheckConstraint('crystal >= 0', name='crystal_not_negative'),
    sa.CheckConstraint('deuterium >= 0', name='deuterium_not_negative'),
    sa.CheckConstraint('metal >= 0', name='metal_not_negative'),
    sa.CheckConstraint('returns_at > arrives_at', name='returns_after_arrives'),
    sa.CheckConstraint('start_planet_id <> target_planet_id', name='target_not_start'),
    sa.ForeignKeyConstraint(['start_planet_id'], ['planets.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['target_planet_id'], ['planets.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_fleets_target_planet_id'), 'fleets', ['target_planet_id'], unique=False)
    op.create_index(op.f('ix_fleets_user_id'), 'fleets', ['user_id'], unique=False)
    op.create_table('fleet_ships',
    sa.Column('fleet_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=40), nullable=False),
    sa.Column('count', sa.Integer(), nullable=False),
    sa.CheckConstraint("kind IN ('small_cargo', 'light_fighter')", name='known_kind'),
    sa.CheckConstraint('count >= 1', name='count_positive'),
    sa.ForeignKeyConstraint(['fleet_id'], ['fleets.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('fleet_id', 'kind')
    )


def downgrade() -> None:
    op.drop_table('fleet_ships')
    op.drop_index(op.f('ix_fleets_user_id'), table_name='fleets')
    op.drop_index(op.f('ix_fleets_target_planet_id'), table_name='fleets')
    op.drop_table('fleets')
