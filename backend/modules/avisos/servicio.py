"""Reglas de Avisos.

Otros módulos NO importan este: publican el evento "aviso.nuevo" y, si Avisos
está cargado, se guarda. Si no, el aviso se pierde pero la operación sigue.
"""

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from fechas import momento_de_operacion
from seguridad import NIVEL_ROL, ROLES, Cuenta

from .models import Aviso, AvisoLeido


def crear_aviso(
    sesion: Session,
    tipo: str,
    mensaje: str,
    para_rol: str = "vendedor",
    para_usuario: str | None = None,
    autor: str | None = None,
    puesto_uuid: str | None = None,
    origen_ref: str | None = None,
    uuid: str | None = None,
    ocurrido_en=None,
) -> tuple[Aviso, bool]:
    """Guarda un aviso. Idempotente por `uuid` y por `origen_ref`."""
    if para_rol not in NIVEL_ROL:
        raise ValueError(para_rol)
    for campo, valor in (("uuid", uuid), ("origen_ref", origen_ref)):
        if valor:
            ya = sesion.scalar(select(Aviso).where(getattr(Aviso, campo) == valor))
            if ya is not None:
                return ya, False
    aviso = Aviso(
        tipo=tipo,
        mensaje=mensaje[:300],
        para_rol=para_rol,
        para_usuario=para_usuario,
        autor=autor,
        puesto_uuid=puesto_uuid,
        origen_ref=origen_ref,
        creado_en=momento_de_operacion(ocurrido_en),
    )
    if uuid:
        aviso.uuid = uuid
    sesion.add(aviso)
    sesion.flush()
    return aviso, True


def _roles_hasta(rol: str) -> list[str]:
    return [r for r in ROLES if NIVEL_ROL[r] <= NIVEL_ROL[rol]]


def consulta_visibles(cuenta: Cuenta):
    """Los avisos para mi rol (o uno menor) y los dirigidos a mí."""
    return select(Aviso).where(
        (Aviso.para_usuario == cuenta.usuario)
        | (Aviso.para_usuario.is_(None) & Aviso.para_rol.in_(_roles_hasta(cuenta.rol)))
    )


def leido_por(cuenta: Cuenta):
    return exists().where(AvisoLeido.aviso_id == Aviso.id, AvisoLeido.usuario == cuenta.usuario)


def marcar_leido(sesion: Session, cuenta: Cuenta, uuid: str) -> bool:
    aviso = sesion.scalar(consulta_visibles(cuenta).where(Aviso.uuid == uuid))
    if aviso is None:
        return False
    ya = sesion.scalar(
        select(AvisoLeido).where(AvisoLeido.aviso_id == aviso.id, AvisoLeido.usuario == cuenta.usuario)
    )
    if ya is None:
        sesion.add(AvisoLeido(aviso_id=aviso.id, usuario=cuenta.usuario))
    sesion.commit()
    return True


def al_recibir_aviso(sesion: Session, datos: dict) -> list[str]:
    """Suscriptor de "aviso.nuevo": lo que otros módulos quieren que alguien lea."""
    crear_aviso(
        sesion,
        tipo=datos["tipo"],
        mensaje=datos["mensaje"],
        para_rol=datos.get("para_rol", "vendedor"),
        para_usuario=datos.get("para_usuario"),
        autor=datos.get("autor"),
        puesto_uuid=datos.get("puesto_uuid"),
        origen_ref=datos.get("origen_ref"),
        ocurrido_en=datos.get("ocurrido_en"),
    )
    return []
