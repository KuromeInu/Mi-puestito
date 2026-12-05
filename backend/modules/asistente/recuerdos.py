"""Lo que el Asistente recuerda del negocio (D-26, ADR-052): leer, guardar y olvidar.

Las reglas (qué se guarda, el límite, la consolidación) viven en `ia/memoria.py`; aquí solo se
habla con la tabla `memorias_asistente`. Los textos se guardan con los nombres reales: solo viven
en la base del negocio. Hacia el proveedor de IA viajan seudonimizados (ADR-034), en el router.
"""

from collections.abc import Awaitable, Callable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from database import sesion_escritura_para
from ia import memoria

from .models import MemoriaAsistente


def todos(sesion: Session) -> list[MemoriaAsistente]:
    """Del más viejo al más nuevo (así los lee el modelo y así se consolidan)."""
    orden = (MemoriaAsistente.creado_en, MemoriaAsistente.id)
    return list(sesion.scalars(select(MemoriaAsistente).order_by(*orden)))


def textos(sesion: Session) -> list[str]:
    return [recuerdo.texto for recuerdo in todos(sesion)]


async def guardar(
    proyecto: str,
    nuevos: list[str],
    repensar: Callable[[list[str]], Awaitable[list[str]]],
) -> list[str]:
    """Guarda los hechos nuevos y devuelve los que de verdad se anotaron (sin repetidos).

    Si con ellos se pasa de `memoria.MAX_RECUERDOS`, `repensar` reescribe la lista entera
    (`memoria.consolidar` vía el router, que oculta y restituye los nombres). La llamada al
    modelo va ANTES de abrir la escritura: el candado de SQLite nunca espera a la red.
    """
    with sesion_escritura_para(proyecto) as sesion:
        existentes = textos(sesion)
    anotados = memoria.sin_repetidos(existentes, [h[: memoria.MAX_TEXTO] for h in nuevos if h.strip()])
    if not anotados:
        return []
    lista = existentes + anotados
    consolidada = None
    if len(lista) > memoria.MAX_RECUERDOS:
        consolidada = [h[: memoria.MAX_TEXTO] for h in await repensar(lista) if h.strip()]
        consolidada = consolidada or lista[-memoria.RECUERDOS_TRAS_CONSOLIDAR :]
    with sesion_escritura_para(proyecto) as sesion:
        if consolidada is None:
            sesion.add_all(MemoriaAsistente(texto=hecho) for hecho in anotados)
        else:
            sesion.execute(delete(MemoriaAsistente))
            sesion.add_all(MemoriaAsistente(texto=hecho) for hecho in consolidada)
        sesion.commit()
    return anotados


def olvidar(sesion: Session, uuid: str) -> None:
    """Olvida un recuerdo. Olvidar dos veces no hace nada (como anular un gasto)."""
    recuerdo = sesion.scalar(select(MemoriaAsistente).where(MemoriaAsistente.uuid == uuid))
    if recuerdo is not None:
        sesion.delete(recuerdo)
        sesion.commit()


def olvidar_todo(sesion: Session) -> None:
    sesion.execute(delete(MemoriaAsistente))
    sesion.commit()
