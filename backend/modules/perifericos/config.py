"""Qué equipos hay conectados al servidor del puesto (ADR-057).

Se lee de `perifericos.json` en la carpeta de datos, nunca del repo: dice qué puertos
tiene la laptop del puesto real. Sin el archivo, no hay equipos y la app funciona igual
que siempre (el peso y el ticket se escriben o se omiten).

La plantilla con todas las opciones está en `config/perifericos.example.json`.
"""

import json
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

import rutas


class ConfigBalanza(BaseModel):
    # ninguna: no hay balanza · simulada: para Staging y la demo · serial: RS-232 (o USB-serie)
    tipo: Literal["ninguna", "simulada", "serial"] = "ninguna"
    puerto: str | None = None  # "/dev/ttyUSB0" en Linux, "COM3" en Windows
    baudios: int = 9600
    # Algunas balanzas solo responden si se les pide el peso (un carácter como "W" o "P").
    # Sin esto se escucha lo que la balanza envía sola. Sale del manual del modelo.
    pedir: str | None = None
    # Cómo leer el peso de lo que envía: el primer grupo es el número. Sale del manual.
    patron: str = r"(-?\d+[.,]\d+)\s*(kg|KG|Kg)?"
    # Si la línea contiene esto, la balanza todavía se mueve ("US" = unstable en muchos modelos)
    marca_inestable: str | None = "US"
    espera_segundos: float = Field(1.5, gt=0, le=10)
    peso_simulado: str = "0.750"


class ConfigImpresora(BaseModel):
    # ninguna · archivo: guarda lo que imprimiría (Staging) · dispositivo: escribe en el puerto
    tipo: Literal["ninguna", "archivo", "dispositivo"] = "ninguna"
    # dispositivo: "/dev/usb/lp0" (USB en Linux). archivo: carpeta, por defecto `impresiones/`
    ruta: str | None = None
    ancho_mm: int = Field(80, ge=40, le=112)
    alto_mm: int = Field(25, ge=15, le=200)  # solo etiquetas


class ConfigPerifericos(BaseModel):
    balanza: ConfigBalanza = ConfigBalanza()
    # Lenguaje ESC/POS (tickets)
    impresora_tickets: ConfigImpresora = ConfigImpresora()
    # Lenguaje TSPL (etiquetas). En la fase 1 (ADR-062) es la misma XP-365B con el rollo de etiquetas
    impresora_etiquetas: ConfigImpresora = ConfigImpresora(ancho_mm=50, alto_mm=25)
    # Lo que va arriba del ticket. Nunca va en el repo: está en este archivo, en la carpeta de datos
    nombre_en_ticket: str = "Mi Puestito"


def ruta_config():
    return rutas.directorio_datos() / "perifericos.json"


def cargar() -> tuple[ConfigPerifericos, str | None]:
    """La configuración y, si el archivo está mal escrito, por qué (para mostrárselo al dueño)."""
    ruta = ruta_config()
    if not ruta.exists():
        return ConfigPerifericos(), None
    try:
        return ConfigPerifericos.model_validate(json.loads(ruta.read_text(encoding="utf-8"))), None
    except (ValueError, ValidationError) as error:
        return ConfigPerifericos(), f"perifericos.json no se pudo leer: {error}"
