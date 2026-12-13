"""Esquemas Pydantic del módulo Ajustes."""

from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class AjustesProyectoSalida(BaseModel):
    """Ajustes que el dueño ve y puede cambiar."""

    model_config = ConfigDict(from_attributes=True)

    proyecto_uuid: str
    # Umbral en céntimos: si el cobro es >= este monto, se pide confirmación
    umbral_confirmacion_cobro: Decimal
    # Tope en céntimos: venta rápida no puede superar este monto
    tope_venta_rapida: Decimal


class AjustesProyectoEntrada(BaseModel):
    """Lo que el dueño puede modificar."""

    umbral_confirmacion_cobro: Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]
    tope_venta_rapida: Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]
