from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

# Igual que en los demás módulos: no se importa de otro para no depender de él
Uuid = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]


class EstadoEquipo(BaseModel):
    conectada: bool
    tipo: str


class EstadoPerifericos(BaseModel):
    """Qué botones mostrar: sin balanza no aparece «Usar el peso de la balanza»."""

    balanza: EstadoEquipo
    impresora_tickets: EstadoEquipo
    impresora_etiquetas: EstadoEquipo
    error_de_configuracion: str | None = None


class PesoSalida(BaseModel):
    kilos: Decimal
    estable: bool


class ImpresionSalida(BaseModel):
    impreso: bool
    mensaje: str


class EtiquetasEntrada(BaseModel):
    ubicaciones: Annotated[list[Uuid], Field(min_length=1, max_length=100)]
    copias: int = Field(1, ge=1, le=5)
