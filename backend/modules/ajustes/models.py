"""Modelos del módulo Ajustes.

Guarda configuraciones por proyecto que el dueño puede cambiar:
- umbral_confirmacion_cobro: monto a partir del cual se pide confirmación antes de
  cobrar (default: S/ 100.00)
- tope_venta_rapida: monto máximo permitido para una venta rápida (default: S/ 500.00)

Los montos se guardan como céntimos enteros en la base (tipo `Dinero`) y viajan
por el API como string decimal (ADR-033).
"""

from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from database import Base, Dinero, FechaHoraUTC
from fechas import ahora_utc


def nuevo_uuid() -> str:
    return str(uuid4())


class AjustesProyecto(Base):
    """Ajustes del dueño por proyecto. Una fila por proyecto."""

    __tablename__ = "ajustes_proyecto"

    id: Mapped[int] = mapped_column(primary_key=True)
    proyecto_uuid: Mapped[str] = mapped_column(String(36), unique=True, index=True)
    # Umbral en soles: si el cobro es >= este monto, se pide confirmación
    umbral_confirmacion_cobro: Mapped[Decimal] = mapped_column(Dinero, default=Decimal("100.00"))
    # Tope en soles: venta rápida no puede superar este monto
    tope_venta_rapida: Mapped[Decimal] = mapped_column(Dinero, default=Decimal("500.00"))
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc)
    actualizado_en: Mapped[datetime] = mapped_column(
        FechaHoraUTC, default=ahora_utc, onupdate=ahora_utc
    )
