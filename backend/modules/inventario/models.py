"""Modelos del módulo Inventario (docs/03-modulos/Modulo-Inventario.md, ADR-031).

El stock NO es un número que se sobreescribe: es la suma de un libro de
movimientos que solo crece (+ compra, − venta, ± ajuste). Así:

- dos ventas simultáneas nunca se pisan (cada una inserta su propio delta),
- la sincronización offline puede aplicar movimientos en cualquier orden y
  el total es el mismo (son conmutativos),
- reenviar una operación no descuenta dos veces: `(origen_tipo, origen_ref)`
  es único.

`productos.stock_actual` es una caché de Σ movimientos que se actualiza con un
incremento atómico en la misma transacción; `conciliar()` la verifica.
Ventas y Compras no tienen clave foránea hacia aquí: funcionan sin Inventario.

Inventario por puestos (ADR-060, D-56): cada movimiento dice DÓNDE ocurrió
(`ubicacion_id`: un puesto o un estante de un puesto). El stock de un puesto es
Σ delta de sus movimientos y los de sus estantes; `stock_actual` sigue siendo el
total de todos los puestos. Un traslado son dos movimientos (sale de uno, entra
al otro) que suman cero, así que el total nunca cambia por mover mercadería.
"""

import enum
from datetime import date, datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, CheckConstraint, Date, Enum, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base, Cantidad, Dinero, FechaHoraUTC
from fechas import ahora_utc


def _enum(clase):
    return Enum(clase, native_enum=False, values_callable=lambda e: [x.value for x in e])


class Unidad(str, enum.Enum):
    UNIDAD = "unidad"
    KG = "kg"
    LITRO = "litro"


class MotivoMovimiento(str, enum.Enum):
    VENTA = "venta"                        # − al registrar un item vendido
    ANULACION_VENTA = "anulacion_venta"    # + al quitar un item de una orden abierta
    COMPRA = "compra"                      # + al recibir un pedido
    AJUSTE = "ajuste"                      # ± conteo físico (contado − calculado)
    MERMA = "merma"                        # − salida sin venta: vencido, dañado, regalado… (lleva causa)
    INGRESO = "ingreso"                    # + entrada sin compra: bonificación, devolución… (lleva causa)
    TRASLADO = "traslado"                  # ± de un puesto a otro (siempre en pareja: suman cero)


class NivelUbicacion(str, enum.Enum):
    PUESTO = "puesto"      # un local físico: vende, almacena o las dos cosas
    ESTANTE = "estante"    # un espacio dentro de un puesto, con su QR


class CausaSalida(str, enum.Enum):
    """Por qué salió mercadería sin venderse (D-64). "perdida" solo la ve el dueño."""

    VENCIDO = "vencido"
    DANADO = "danado"
    REGALADO = "regalado"
    CONSUMO_CASA = "consumo_casa"
    PERDIDA = "perdida"
    OTRO = "otro"


class CausaIngreso(str, enum.Enum):
    """Por qué entró mercadería sin una compra (D-63)."""

    BONIFICACION = "bonificacion"            # el proveedor regaló o "yapó"
    DEVOLUCION_CLIENTE = "devolucion_cliente"
    STOCK_INICIAL = "stock_inicial"          # lo que ya había al empezar a usar la app
    OTRO = "otro"


class Ubicacion(Base):
    """Puesto o estante (ADR-060). `codigo` va en el QR y nunca cambia;
    `corto` ("P1", "P1-E03") es lo que se lee en la etiqueta y en pantalla."""

    __tablename__ = "ubicaciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid4()))
    codigo: Mapped[str] = mapped_column(String(20), unique=True)
    corto: Mapped[str] = mapped_column(String(20))
    nombre: Mapped[str] = mapped_column(String(60))
    nivel: Mapped[NivelUbicacion] = mapped_column(_enum(NivelUbicacion))
    # Solo los estantes tienen padre: el puesto donde están
    padre_id: Mapped[int | None] = mapped_column(ForeignKey("ubicaciones.id"), index=True)
    vende: Mapped[bool] = mapped_column(Boolean, default=False)
    almacena: Mapped[bool] = mapped_column(Boolean, default=True)
    activa: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc)

    padre: Mapped["Ubicacion | None"] = relationship(remote_side=[id])

    @property
    def puesto_id(self) -> int:
        return self.padre_id if self.nivel == NivelUbicacion.ESTANTE and self.padre_id else self.id


class Producto(Base):
    __tablename__ = "productos"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid4()))
    # Nombre único del producto en el sistema (Modulo-Compras lo exige)
    nombre: Mapped[str] = mapped_column(String(120), unique=True)
    codigo_barras: Mapped[str | None] = mapped_column(String(32), unique=True)
    unidad: Mapped[Unidad] = mapped_column(_enum(Unidad), default=Unidad.UNIDAD)
    precio_venta: Mapped[Decimal | None] = mapped_column(Dinero)
    stock_actual: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    # Debajo de esto, el sistema sugiere pedirlo al proveedor
    stock_minimo: Mapped[Decimal | None] = mapped_column(Cantidad)
    tiene_vencimiento: Mapped[bool] = mapped_column(default=False)
    foto: Mapped[str | None] = mapped_column(Text, default=None)
    # Lo que costó UNA unidad (kg, litro) en la última compra recibida: monto ÷ cantidad (D-22)
    costo_ultimo: Mapped[Decimal | None] = mapped_column(Dinero)
    # Cuándo vence lo más antiguo que queda: el lote que hay que vender primero (D-22)
    vence_el: Mapped[date | None] = mapped_column(Date)
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc)
    actualizado_en: Mapped[datetime] = mapped_column(
        FechaHoraUTC, default=ahora_utc, onupdate=ahora_utc
    )

    movimientos: Mapped[list["MovimientoInventario"]] = relationship(back_populates="producto")


class MovimientoInventario(Base):
    __tablename__ = "movimientos_inventario"
    __table_args__ = (
        # Idempotencia: el mismo item vendido (o ajuste, o recepción) nunca
        # mueve el stock dos veces aunque la tablet reenvíe la operación
        UniqueConstraint("origen_tipo", "origen_ref", name="uq_movimiento_origen"),
        CheckConstraint("delta != 0", name="ck_movimiento_delta_no_cero"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    delta: Mapped[Decimal] = mapped_column(Cantidad)
    motivo: Mapped[MotivoMovimiento] = mapped_column(_enum(MotivoMovimiento))
    # De dónde viene: "item_venta", "ajuste", "recepcion"… + el uuid del origen
    origen_tipo: Mapped[str] = mapped_column(String(40))
    origen_ref: Mapped[str] = mapped_column(String(36))
    nota: Mapped[str | None] = mapped_column(String(200))
    # Dónde ocurrió (puesto o estante). Los movimientos de antes de los puestos
    # se pasaron al "Puesto 1" en la migración 0009.
    ubicacion_id: Mapped[int | None] = mapped_column(ForeignKey("ubicaciones.id"), index=True)
    # Solo mermas e ingresos: por qué (CausaSalida / CausaIngreso)
    causa: Mapped[str | None] = mapped_column(String(20))
    # Caducidad del lote movido: permite varios lotes del mismo producto con fechas distintas
    vence_el: Mapped[date | None] = mapped_column(Date, default=None)
    # Quién lo registró (nombre de usuario), si vino de una pantalla de gestión o venta/compra
    registrado_por: Mapped[str | None] = mapped_column(String(30))
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc, index=True)

    producto: Mapped[Producto] = relationship(back_populates="movimientos")
    ubicacion: Mapped[Ubicacion | None] = relationship()


class Traslado(Base):
    """Mercadería que pasa de un puesto (o estante) a otro (D-57).

    Se registra cuando ya se movió: cada item genera una salida en el origen y
    una entrada en el destino. Una "lista de reposición" es un traslado con
    varios productos.
    """

    __tablename__ = "traslados"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True)
    origen_id: Mapped[int] = mapped_column(ForeignKey("ubicaciones.id"))
    destino_id: Mapped[int] = mapped_column(ForeignKey("ubicaciones.id"))
    nota: Mapped[str | None] = mapped_column(String(200))
    registrado_por: Mapped[str | None] = mapped_column(String(30))
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc, index=True)

    origen: Mapped[Ubicacion] = relationship(foreign_keys=[origen_id])
    destino: Mapped[Ubicacion] = relationship(foreign_keys=[destino_id])
    items: Mapped[list["ItemTraslado"]] = relationship(
        back_populates="traslado", cascade="all, delete-orphan"
    )


class ItemTraslado(Base):
    __tablename__ = "items_traslado"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True)
    traslado_id: Mapped[int] = mapped_column(ForeignKey("traslados.id", ondelete="CASCADE"), index=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    cantidad: Mapped[Decimal] = mapped_column(Cantidad)

    traslado: Mapped[Traslado] = relationship(back_populates="items")
    producto: Mapped[Producto] = relationship()


class PendienteInventariar(Base):
    """Mercadería recibida en Compras que falta ubicar o inventariar en su stand."""

    __tablename__ = "pendientes_inventariar"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid4()))
    origen_ref: Mapped[str] = mapped_column(String(36), unique=True)
    orden_uuid: Mapped[str] = mapped_column(String(36), index=True)
    proveedor_nombre: Mapped[str] = mapped_column(String(120))
    producto_id: Mapped[int | None] = mapped_column(ForeignKey("productos.id"), index=True)
    nombre_producto: Mapped[str] = mapped_column(String(120))
    cantidad_pedida: Mapped[str | None] = mapped_column(String(60))
    monto: Mapped[Decimal | None] = mapped_column(Dinero)
    destino_uuid: Mapped[str | None] = mapped_column(String(36))
    vence_el: Mapped[date | None] = mapped_column(Date, default=None)
    recibido_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc, index=True)
    completado_en: Mapped[datetime | None] = mapped_column(FechaHoraUTC, default=None)
    descartado: Mapped[bool] = mapped_column(Boolean, default=False)

    producto: Mapped["Producto | None"] = relationship()
