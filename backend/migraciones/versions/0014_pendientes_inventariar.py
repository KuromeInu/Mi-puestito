"""Tabla pendientes_inventariar para recepciones pendientes de ubicar en stand.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-13 02:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0014"
down_revision: Union[str, Sequence[str], None] = "0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "pendientes_inventariar",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uuid", sa.String(length=36), nullable=False),
        sa.Column("origen_ref", sa.String(length=36), nullable=False),
        sa.Column("orden_uuid", sa.String(length=36), nullable=False),
        sa.Column("proveedor_nombre", sa.String(length=120), nullable=False),
        sa.Column("producto_id", sa.Integer(), nullable=True),
        sa.Column("nombre_producto", sa.String(length=120), nullable=False),
        sa.Column("cantidad_pedida", sa.String(length=60), nullable=True),
        sa.Column("monto", sa.Integer(), nullable=True),
        sa.Column("destino_uuid", sa.String(length=36), nullable=True),
        sa.Column("vence_el", sa.Date(), nullable=True),
        sa.Column("recibido_en", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completado_en", sa.DateTime(timezone=True), nullable=True),
        sa.Column("descartado", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["producto_id"], ["productos.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("origen_ref", name="uq_pendientes_inventariar_origen_ref"),
        sa.UniqueConstraint("uuid", name="uq_pendientes_inventariar_uuid"),
    )
    op.create_index(
        "ix_pendientes_inventariar_orden_uuid", "pendientes_inventariar", ["orden_uuid"]
    )
    op.create_index(
        "ix_pendientes_inventariar_producto_id", "pendientes_inventariar", ["producto_id"]
    )
    op.create_index(
        "ix_pendientes_inventariar_recibido_en", "pendientes_inventariar", ["recibido_en"]
    )


def downgrade() -> None:
    op.drop_index("ix_pendientes_inventariar_recibido_en", table_name="pendientes_inventariar")
    op.drop_index("ix_pendientes_inventariar_producto_id", table_name="pendientes_inventariar")
    op.drop_index("ix_pendientes_inventariar_orden_uuid", table_name="pendientes_inventariar")
    op.drop_table("pendientes_inventariar")
