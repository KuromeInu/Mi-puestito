"""Foto del producto en inventario (data URL compacta o URL HTTPS).

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-13 01:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0012"
down_revision: Union[str, Sequence[str], None] = "0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("productos", sa.Column("foto", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("productos", "foto")
