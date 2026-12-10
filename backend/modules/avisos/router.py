"""Router del módulo Avisos (D-62, D-66).

El celular consulta `GET /api/avisos` cada tanto (sin red, no llegan: se ven
al volver). Importar este router suscribe Avisos a "aviso.nuevo".
"""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import eventos
from database import obtener_sesion, obtener_sesion_escritura
from seguridad import Cuenta, cuenta_autenticada

from . import servicio
from .models import Aviso
from .schemas import AvisarAlDuenoEntrada, AvisoSalida, Pendientes

router = APIRouter(prefix="/api/avisos", tags=["avisos"])

eventos.suscribir("aviso.nuevo", "avisos.guardar", servicio.al_recibir_aviso)


@router.get("", response_model=list[AvisoSalida])
def listar(
    sesion: Session = Depends(obtener_sesion),
    cuenta: Cuenta = Depends(cuenta_autenticada),
    solo_sin_leer: bool = False,
    limite: int = Query(50, ge=1, le=200),
):
    leido = servicio.leido_por(cuenta)
    consulta = (
        servicio.consulta_visibles(cuenta)
        .add_columns(leido)
        .order_by(Aviso.creado_en.desc(), Aviso.id.desc())
        .limit(limite)
    )
    if solo_sin_leer:
        consulta = consulta.where(~leido)
    return [
        AvisoSalida(
            uuid=a.uuid, tipo=a.tipo, mensaje=a.mensaje, para_rol=a.para_rol, autor=a.autor,
            puesto_uuid=a.puesto_uuid, creado_en=a.creado_en, leido=bool(es_leido),
        )
        for a, es_leido in sesion.execute(consulta).all()
    ]


@router.get("/pendientes", response_model=Pendientes)
def pendientes(sesion: Session = Depends(obtener_sesion), cuenta: Cuenta = Depends(cuenta_autenticada)):
    """Cuántos avisos sin leer tengo: para el número junto a "Avisos"."""
    sub = servicio.consulta_visibles(cuenta).where(~servicio.leido_por(cuenta)).subquery()
    return Pendientes(sin_leer=sesion.scalar(select(func.count()).select_from(sub)) or 0)


@router.post("/{uuid}/leido", status_code=status.HTTP_204_NO_CONTENT)
def marcar_leido(
    uuid: str,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(cuenta_autenticada),
) -> Response:
    if not servicio.marcar_leido(sesion, cuenta, uuid):
        raise HTTPException(status_code=404, detail="No encontramos ese aviso.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/al-dueno", response_model=AvisoSalida, status_code=status.HTTP_201_CREATED)
def avisar_al_dueno(
    datos: AvisarAlDuenoEntrada,
    respuesta: Response,
    sesion: Session = Depends(obtener_sesion_escritura),
    cuenta: Cuenta = Depends(cuenta_autenticada),
):
    """D-66: cualquier rol le deja un mensaje al dueño. Reenviar no lo duplica."""
    aviso, creado = servicio.crear_aviso(
        sesion, tipo="mensaje", mensaje=datos.mensaje, para_rol="dueno", autor=cuenta.usuario,
        puesto_uuid=datos.puesto_uuid, uuid=datos.uuid, ocurrido_en=datos.ocurrido_en,
    )
    sesion.commit()
    if not creado:
        respuesta.status_code = status.HTTP_200_OK  # reenvío de la cola
    return AvisoSalida(
        uuid=aviso.uuid, tipo=aviso.tipo, mensaje=aviso.mensaje, para_rol=aviso.para_rol, autor=aviso.autor,
        puesto_uuid=aviso.puesto_uuid, creado_en=aviso.creado_en, leido=False,
    )
