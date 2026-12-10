"""Peso de la balanza conectada al servidor del puesto (ADR-057, D-39).

La balanza pesa, el celular sugiere: el peso llega a la venta como **sugerido** y la
vendedora lo confirma o lo corrige. Si la balanza no responde, se escribe a mano: nunca
se bloquea una venta.

Cada modelo envía el peso a su manera; cómo leerlo (`patron`, `pedir`) va en
`perifericos.json` según el manual de la balanza que se compre.
"""

import re
import time
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from .config import ConfigBalanza


class SinBalanza(Exception):
    """No hay balanza o no respondió."""


@dataclass
class Lectura:
    kilos: Decimal
    estable: bool
    crudo: str


def interpretar(texto: str, config: ConfigBalanza) -> Lectura | None:
    """La última línea con un peso. `None` si no hay ninguna."""
    patron = re.compile(config.patron)
    lineas = [parte.strip() for parte in re.split(r"[\r\n]+", texto) if parte.strip()]
    for linea in reversed(lineas):
        encontrado = patron.search(linea)
        if not encontrado:
            continue
        try:
            kilos = Decimal(encontrado.group(1).replace(",", "."))
        except InvalidOperation:
            continue
        inestable = bool(config.marca_inestable and config.marca_inestable in linea)
        return Lectura(kilos=kilos.quantize(Decimal("0.001")), estable=not inestable, crudo=linea)
    return None


def leer(config: ConfigBalanza) -> Lectura:
    if config.tipo == "ninguna":
        raise SinBalanza("No hay balanza conectada en este puesto.")
    if config.tipo == "simulada":
        return Lectura(kilos=Decimal(config.peso_simulado), estable=True, crudo="simulada")
    if not config.puerto:
        raise SinBalanza("Falta el puerto de la balanza en perifericos.json.")
    try:
        import serial  # pyserial: solo hace falta donde hay una balanza
    except ImportError as error:
        raise SinBalanza("Falta instalar pyserial en el servidor del puesto.") from error
    try:
        with serial.Serial(config.puerto, config.baudios, timeout=0.2) as puerto:
            puerto.reset_input_buffer()
            if config.pedir:
                puerto.write(config.pedir.encode("ascii"))
            recibido = b""
            limite = time.monotonic() + config.espera_segundos
            while time.monotonic() < limite:
                recibido += puerto.read(64)
                lectura = interpretar(recibido.decode("ascii", errors="ignore"), config)
                if lectura and lectura.estable:
                    return lectura
            lectura = interpretar(recibido.decode("ascii", errors="ignore"), config)
    except serial.SerialException as error:
        raise SinBalanza(
            "La balanza no respondió. Revisa que esté prendida y con el cable puesto."
        ) from error
    if lectura is None:
        raise SinBalanza("La balanza no envió un peso. Pon el producto y vuelve a intentar.")
    return lectura
