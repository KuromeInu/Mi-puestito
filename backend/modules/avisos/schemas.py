"""Esquemas del módulo Avisos."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

Uuid = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]


class AvisoSalida(BaseModel):
    uuid: str
    tipo: str
    mensaje: str
    para_rol: Literal["vendedor", "gestor", "dueno"]
    autor: str | None
    puesto_uuid: str | None
    creado_en: datetime
    leido: bool


class AvisarAlDuenoEntrada(BaseModel):
    """D-66: quien vende le escribe al dueño ("se acabó el arroz", "vino el proveedor")."""

    uuid: Uuid
    mensaje: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    puesto_uuid: Uuid | None = None
    ocurrido_en: datetime | None = None


class Pendientes(BaseModel):
    sin_leer: int
