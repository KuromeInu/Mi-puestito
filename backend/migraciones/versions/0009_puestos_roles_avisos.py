"""Inventario por puestos y estantes, traslados, causas, venta con puesto y avisos.

ADR-060 (puestos intercambiables), D-56/D-57/D-58/D-63/D-64 y D-66.
Lo que ya existía se asigna al "Puesto 1": un negocio con un solo puesto
sigue viendo exactamente el mismo stock.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-10
"""

from datetime import datetime, timezone
from typing import Sequence, Union
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: Union[str, Sequence[str], None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    ubicaciones = op.create_table(
        "ubicaciones",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uuid", sa.String(36), nullable=False),
        sa.Column("codigo", sa.String(20), nullable=False),
        sa.Column("corto", sa.String(20), nullable=False),
        sa.Column("nombre", sa.String(60), nullable=False),
        sa.Column("nivel", sa.Enum("puesto", "estante", name="nivelubicacion", native_enum=False), nullable=False),
        sa.Column("padre_id", sa.Integer(), nullable=True),
        sa.Column("vende", sa.Boolean(), nullable=False),
        sa.Column("almacena", sa.Boolean(), nullable=False),
        sa.Column("activa", sa.Boolean(), nullable=False),
        sa.Column("creado_en", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["padre_id"], ["ubicaciones.id"], name="fk_ubicaciones_padre"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("uuid", name="uq_ubicaciones_uuid"),
        sa.UniqueConstraint("codigo", name="uq_ubicaciones_codigo"),
    )
    op.create_index("ix_ubicaciones_padre_id", "ubicaciones", ["padre_id"])

    # El puesto que ya existía: vende y almacena, como hasta hoy. Sin id fijo: en PostgreSQL un id
    # escrito a mano no avanza la secuencia y el siguiente puesto chocaría con este.
    op.bulk_insert(ubicaciones, [{
        "uuid": str(uuid4()), "codigo": "MP-UB-0001", "corto": "P1", "nombre": "Puesto 1",
        "nivel": "puesto", "padre_id": None, "vende": True, "almacena": True, "activa": True,
        "creado_en": datetime.now(timezone.utc),
    }])

    with op.batch_alter_table("movimientos_inventario") as batch:
        batch.add_column(sa.Column("ubicacion_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("causa", sa.String(20), nullable=True))
        batch.add_column(sa.Column("registrado_por", sa.String(30), nullable=True))
        batch.create_foreign_key("fk_movimientos_ubicacion", "ubicaciones", ["ubicacion_id"], ["id"])
        batch.create_index("ix_movimientos_inventario_ubicacion_id", ["ubicacion_id"])
    op.execute(
        "UPDATE movimientos_inventario SET ubicacion_id = "
        "(SELECT id FROM ubicaciones WHERE codigo = 'MP-UB-0001') WHERE ubicacion_id IS NULL"
    )

    op.create_table(
        "traslados",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uuid", sa.String(36), nullable=False),
        sa.Column("origen_id", sa.Integer(), nullable=False),
        sa.Column("destino_id", sa.Integer(), nullable=False),
        sa.Column("nota", sa.String(200), nullable=True),
        sa.Column("registrado_por", sa.String(30), nullable=True),
        sa.Column("creado_en", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["origen_id"], ["ubicaciones.id"], name="fk_traslados_origen"),
        sa.ForeignKeyConstraint(["destino_id"], ["ubicaciones.id"], name="fk_traslados_destino"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("uuid", name="uq_traslados_uuid"),
    )
    op.create_index("ix_traslados_creado_en", "traslados", ["creado_en"])
    op.create_table(
        "items_traslado",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uuid", sa.String(36), nullable=False),
        sa.Column("traslado_id", sa.Integer(), nullable=False),
        sa.Column("producto_id", sa.Integer(), nullable=False),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["traslado_id"], ["traslados.id"], name="fk_items_traslado_traslado", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["producto_id"], ["productos.id"], name="fk_items_traslado_producto"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("uuid", name="uq_items_traslado_uuid"),
    )
    op.create_index("ix_items_traslado_traslado_id", "items_traslado", ["traslado_id"])

    # Ventas guarda el puesto como texto, sin clave foránea (módulos independientes)
    with op.batch_alter_table("ventas") as batch:
        batch.add_column(sa.Column("puesto_uuid", sa.String(36), nullable=True))

    op.create_table(
        "avisos",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("uuid", sa.String(36), nullable=False),
        sa.Column("tipo", sa.String(30), nullable=False),
        sa.Column("mensaje", sa.String(300), nullable=False),
        sa.Column("para_rol", sa.String(10), nullable=False),
        sa.Column("para_usuario", sa.String(30), nullable=True),
        sa.Column("autor", sa.String(30), nullable=True),
        sa.Column("puesto_uuid", sa.String(36), nullable=True),
        sa.Column("origen_ref", sa.String(80), nullable=True),
        sa.Column("creado_en", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("uuid", name="uq_avisos_uuid"),
        sa.UniqueConstraint("origen_ref", name="uq_avisos_origen_ref"),
    )
    op.create_index("ix_avisos_creado_en", "avisos", ["creado_en"])
    op.create_table(
        "avisos_leidos",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("aviso_id", sa.Integer(), nullable=False),
        sa.Column("usuario", sa.String(30), nullable=False),
        sa.Column("leido_en", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["aviso_id"], ["avisos.id"], name="fk_avisos_leidos_aviso", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("aviso_id", "usuario", name="uq_aviso_leido_por"),
    )


def downgrade() -> None:
    op.drop_table("avisos_leidos")
    op.drop_index("ix_avisos_creado_en", table_name="avisos")
    op.drop_table("avisos")
    with op.batch_alter_table("ventas") as batch:
        batch.drop_column("puesto_uuid")
    op.drop_index("ix_items_traslado_traslado_id", table_name="items_traslado")
    op.drop_table("items_traslado")
    op.drop_index("ix_traslados_creado_en", table_name="traslados")
    op.drop_table("traslados")
    with op.batch_alter_table("movimientos_inventario") as batch:
        batch.drop_index("ix_movimientos_inventario_ubicacion_id")
        batch.drop_constraint("fk_movimientos_ubicacion", type_="foreignkey")
        batch.drop_column("registrado_por")
        batch.drop_column("causa")
        batch.drop_column("ubicacion_id")
    op.drop_index("ix_ubicaciones_padre_id", table_name="ubicaciones")
    op.drop_table("ubicaciones")
