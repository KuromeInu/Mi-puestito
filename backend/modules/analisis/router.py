"""Router del módulo Análisis (Fase 7): ¿el puesto es rentable? Solo lectura."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database import obtener_sesion
from seguridad import solo_dueno

from . import servicio
from .schemas import AnalisisDelPeriodo, Periodo

# Si el negocio gana o pierde es del dueño (ADR-059)
router = APIRouter(prefix="/api/analisis", tags=["analisis"], dependencies=[Depends(solo_dueno)])


@router.get("", response_model=AnalisisDelPeriodo)
def del_periodo(periodo: Periodo = Query("semana"), sesion: Session = Depends(obtener_sesion)):
    """Vendido, pagado a proveedores, gastos del puesto y de la casa, y lo que quedó libre."""
    return servicio.del_periodo(sesion, periodo)
