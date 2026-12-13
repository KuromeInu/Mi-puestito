"""Router del módulo Ajustes.

Configuración por proyecto que el dueño puede cambiar:
- Umbral de confirmación de cobro (default S/ 100.00)
- Tope de venta rápida (default S/ 500.00)

Solo el dueño ve y modifica estos ajustes.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import obtener_sesion, obtener_sesion_escritura
from seguridad import Cuenta, solo_dueno

from . import servicio
from .schemas import AjustesProyectoEntrada, AjustesProyectoSalida

router = APIRouter(prefix="/api/ajustes", tags=["ajustes"])


@router.get("", response_model=AjustesProyectoSalida)
def leer_ajustes(
    sesion: Session = Depends(obtener_sesion),
    cuenta: Cuenta = Depends(solo_dueno),
):
    """Lee los ajustes del proyecto autenticado."""
    return servicio.obtener_ajustes(sesion, cuenta.proyecto)


@router.patch("", response_model=AjustesProyectoSalida)
def editar_ajustes(
    datos: AjustesProyectoEntrada,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(solo_dueno),
):
    """Actualiza los ajustes del proyecto (solo dueño)."""
    resultado = servicio.actualizar_ajustes(sesion, cuenta.proyecto, datos)
    sesion.commit()
    return resultado
