"""Reglas del módulo Ajustes.

Lee y actualiza la configuración por proyecto: umbral de confirmación de cobro y tope de
venta rápida. Los valores se leen en cada cobro, así que la tabla no se ensucia con una fila
por request: si no existe todavía, se responde con los valores por defecto sin crear nada.
"""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AjustesProyecto
from .schemas import AjustesProyectoEntrada, AjustesProyectoSalida

UMBRAL_POR_DEFECTO = Decimal("100.00")  # S/ 100.00
TOPE_POR_DEFECTO = Decimal("500.00")  # S/ 500.00


def _salida(ajustes: AjustesProyecto | None, proyecto_uuid: str) -> AjustesProyectoSalida:
    """La fila guardada, o los valores por defecto si el proyecto aún no la tiene."""
    if ajustes is None:
        return AjustesProyectoSalida(
            proyecto_uuid=proyecto_uuid,
            umbral_confirmacion_cobro=UMBRAL_POR_DEFECTO,
            tope_venta_rapida=TOPE_POR_DEFECTO,
        )
    return AjustesProyectoSalida.model_validate(ajustes)


def obtener_ajustes(sesion: Session, proyecto_uuid: str) -> AjustesProyectoSalida:
    """Lee los ajustes del proyecto. Sin fila todavía, responde con los valores por defecto."""
    ajustes = sesion.scalar(
        select(AjustesProyecto).where(AjustesProyecto.proyecto_uuid == proyecto_uuid)
    )
    return _salida(ajustes, proyecto_uuid)


def actualizar_ajustes(
    sesion: Session, proyecto_uuid: str, datos: AjustesProyectoEntrada
) -> AjustesProyectoSalida:
    """Guarda los ajustes del proyecto (solo el dueño llega a este endpoint)."""
    ajustes = sesion.scalar(
        select(AjustesProyecto).where(AjustesProyecto.proyecto_uuid == proyecto_uuid)
    )
    if ajustes is None:
        ajustes = AjustesProyecto(
            proyecto_uuid=proyecto_uuid,
            umbral_confirmacion_cobro=datos.umbral_confirmacion_cobro,
            tope_venta_rapida=datos.tope_venta_rapida,
        )
        sesion.add(ajustes)
    else:
        ajustes.umbral_confirmacion_cobro = datos.umbral_confirmacion_cobro
        ajustes.tope_venta_rapida = datos.tope_venta_rapida
    sesion.flush()
    return AjustesProyectoSalida.model_validate(ajustes)
