"""Fecha de caducidad por lote en movimientos_inventario.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-13 02:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0013"
down_revision: Union[str, Sequence[str], None] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("movimientos_inventario", sa.Column("vence_el", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("movimientos_inventario") as batch_op:
        batch_op.drop_column("vence_el")
