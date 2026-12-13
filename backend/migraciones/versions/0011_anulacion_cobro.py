"""Anulación de cobro: campos en pagos, estado de venta, y eventos (Orden 11, paso 4)

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-12 20:45:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0011"
down_revision: Union[str, Sequence[str], None] = "0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Enum SQLite: el modelo usa Enum nativo, la migración debe declararlo con el
    # mismo nombre para que compare_metadata no marque modify_type.
    estado_pago = sa.Enum("valido", "anulado", name="estadopago", native_enum=False)
    estado_anulacion_venta = sa.Enum("cobro_anulado", name="estadoanulacionventa", native_enum=False)

    # 1) Campos de anulación en pagos
    op.add_column(
        "pagos",
        sa.Column("estado", estado_pago, nullable=False, server_default="valido"),
    )
    op.execute("CREATE INDEX ix_pagos_estado ON pagos (estado)")
    op.add_column("pagos", sa.Column("motivo_anulacion", sa.String(length=500), nullable=True))
    op.add_column("pagos", sa.Column("anulado_en", sa.DateTime(timezone=True), nullable=True))
    op.add_column("pagos", sa.Column("anulado_por", sa.String(length=120), nullable=True))

    # 2) Estado de anulación en ventas (para que quede claro en la UI)
    op.add_column("ventas", sa.Column("estado_anulacion", estado_anulacion_venta, nullable=True))


def downgrade() -> None:
    op.drop_column("ventas", "estado_anulacion")
    op.drop_index("ix_pagos_estado", table_name="pagos")
    op.drop_column("pagos", "anulado_por")
    op.drop_column("pagos", "anulado_en")
    op.drop_column("pagos", "motivo_anulacion")
    op.drop_column("pagos", "estado")
