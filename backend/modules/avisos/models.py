"""Avisos entre las personas del negocio (D-62, D-66).

Un aviso va dirigido a un rol mínimo ("gestor" lo ven gestor y dueño) o a un
usuario concreto. Cada usuario marca sus avisos como leídos por separado.
"""

from datetime import datetime
from uuid import uuid4

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from database import Base, FechaHoraUTC
from fechas import ahora_utc


class Aviso(Base):
    __tablename__ = "avisos"

    id: Mapped[int] = mapped_column(primary_key=True)
    uuid: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid4()))
    # "stock_en_otro_puesto", "traslado", "perdida", "mensaje"…
    tipo: Mapped[str] = mapped_column(String(30))
    mensaje: Mapped[str] = mapped_column(String(300))
    para_rol: Mapped[str] = mapped_column(String(10))
    para_usuario: Mapped[str | None] = mapped_column(String(30))
    autor: Mapped[str | None] = mapped_column(String(30))
    puesto_uuid: Mapped[str | None] = mapped_column(String(36))
    # Idempotencia: el mismo hecho (p. ej. un item vendido) nunca avisa dos veces
    origen_ref: Mapped[str | None] = mapped_column(String(80), unique=True)
    creado_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc, index=True)


class AvisoLeido(Base):
    __tablename__ = "avisos_leidos"
    __table_args__ = (UniqueConstraint("aviso_id", "usuario", name="uq_aviso_leido_por"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    aviso_id: Mapped[int] = mapped_column(ForeignKey("avisos.id", ondelete="CASCADE"))
    usuario: Mapped[str] = mapped_column(String(30))
    leido_en: Mapped[datetime] = mapped_column(FechaHoraUTC, default=ahora_utc)
