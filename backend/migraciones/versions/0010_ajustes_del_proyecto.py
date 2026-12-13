"""ajustes del proyecto: umbral de confirmación de cobro y tope de venta rápida (Orden 11, paso 3)

Revision ID: 524b1ed728dc
Revises: 0009
Create Date: 2026-12-12 19:45:50.542084

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0010"
down_revision: Union[str, Sequence[str], None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ajustes_proyecto",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("proyecto_uuid", sa.String(length=36), nullable=False),
        sa.Column("umbral_confirmacion_cobro", sa.Integer(), nullable=False, server_default="10000"),
        sa.Column("tope_venta_rapida", sa.Integer(), nullable=False, server_default="50000"),
        sa.Column("creado_en", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actualizado_en", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    # El `server_default` está en céntimos: la columna guarda enteros (tipo `Dinero`),
    # los valores de los modelos están en soles y se convierten al guardar.
    op.create_index(
        "ix_ajustes_proyecto_proyecto_uuid", "ajustes_proyecto", ["proyecto_uuid"], unique=True
    )


def downgrade() -> None:
    op.drop_index("ix_ajustes_proyecto_proyecto_uuid", table_name="ajustes_proyecto")
    op.drop_table("ajustes_proyecto")
