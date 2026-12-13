"""Cómo llegan los bytes a la impresora (ADR-057).

- `dispositivo`: se escriben en el puerto. En Linux, una impresora USB aparece como
  `/dev/usb/lp0` y basta con escribir ahí (el usuario del servicio va en el grupo `lp`).
- `archivo`: se guardan en `impresiones/` de la carpeta de datos. Sirve en Staging para
  ver qué se habría impreso, sin la impresora.
"""

import threading
from datetime import datetime
from pathlib import Path

import rutas

from .config import ConfigImpresora

_candado = threading.Lock()  # dos tickets a la vez no se mezclan en el papel


class SinImpresora(Exception):
    """No hay impresora configurada o no respondió: la app sigue, sin papel."""


def enviar_ticket_windows(config: ConfigImpresora, renglones: list, ancho_mm: int) -> str:
    from .impresion_windows import imprimir_ticket_windows

    with _candado:
        return imprimir_ticket_windows(renglones, ancho_mm, impresora=config.ruta)


def enviar_etiquetas_windows(config: ConfigImpresora, etiquetas: list, copias: int) -> str:
    from .impresion_windows import imprimir_etiquetas_windows

    with _candado:
        return imprimir_etiquetas_windows(
            etiquetas,
            ancho_mm=config.ancho_mm,
            alto_mm=config.alto_mm,
            copias=copias,
            impresora=config.ruta,
        )


def enviar(config: ConfigImpresora, datos: bytes, nombre: str) -> str:
    """Envía y devuelve dónde quedó (para Staging)."""
    if config.tipo == "ninguna":
        raise SinImpresora("No hay impresora conectada en este puesto.")
    with _candado:
        if config.tipo == "archivo":
            carpeta = Path(config.ruta) if config.ruta else rutas.directorio_datos() / "impresiones"
            carpeta.mkdir(parents=True, exist_ok=True)
            destino = carpeta / f"{datetime.now():%Y%m%d-%H%M%S-%f}-{nombre}.bin"
            destino.write_bytes(datos)
            return str(destino)
        if not config.ruta:
            raise SinImpresora("Falta el puerto de la impresora en perifericos.json.")
        try:
            with open(config.ruta, "wb", buffering=0) as puerto:
                puerto.write(datos)
        except OSError as error:
            raise SinImpresora(
                "La impresora no respondió. Revisa que esté prendida, con papel y con el cable puesto."
            ) from error
        return config.ruta
