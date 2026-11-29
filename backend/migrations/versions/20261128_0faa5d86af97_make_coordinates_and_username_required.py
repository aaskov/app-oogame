"""make coordinates and username required

Revision ID: 0faa5d86af97
Revises: 8a411d6206f3
Create Date: 2026-11-28 08:51:03.077554
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0faa5d86af97'
down_revision: str | None = '8a411d6206f3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # docs/adr/0118, the contract step: the backend sets these values for each
    # new row (#84), and the prep migration filled each old row.
    op.alter_column('planets', 'galaxy',
               existing_type=sa.INTEGER(),
               nullable=False)
    op.alter_column('planets', 'system',
               existing_type=sa.INTEGER(),
               nullable=False)
    op.alter_column('planets', 'position',
               existing_type=sa.INTEGER(),
               nullable=False)
    op.alter_column('users', 'username',
               existing_type=sa.VARCHAR(length=20),
               nullable=False)


def downgrade() -> None:
    op.alter_column('users', 'username',
               existing_type=sa.VARCHAR(length=20),
               nullable=True)
    op.alter_column('planets', 'position',
               existing_type=sa.INTEGER(),
               nullable=True)
    op.alter_column('planets', 'system',
               existing_type=sa.INTEGER(),
               nullable=True)
    op.alter_column('planets', 'galaxy',
               existing_type=sa.INTEGER(),
               nullable=True)
