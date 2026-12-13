"""Qué equipos hay conectados al servidor del puesto (ADR-057).

Se lee de `perifericos.json` en la carpeta de datos, nunca del repo: dice qué puertos
tiene la laptop del puesto real. Sin el archivo, no hay equipos y la app funciona igual
que siempre (el peso y el ticket se escriben o se omiten).

La plantilla con todas las opciones está en `config/perifericos.example.json`.
"""

import json
import os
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
    # windows: imprime mediante el controlador de Windows (p. ej. Canon G4010 series)
    tipo: Literal["ninguna", "archivo", "dispositivo", "windows"] = "ninguna"
    # dispositivo: "/dev/usb/lp0" · archivo: carpeta · windows: nombre de impresora (None = predeterminada)
    ruta: str | None = None
    ancho_mm: int = Field(80, ge=40, le=112)
    alto_mm: int = Field(25, ge=15, le=200)  # solo etiquetas


class TextoTicket(BaseModel):
    nombre: str
    mensaje: str = ""
    # Solo la práctica guarda su ancho aquí: el rollo real es de la impresora, uno para todos
    ancho_mm: int | None = Field(None, ge=40, le=112)


class ConfigPerifericos(BaseModel):
    balanza: ConfigBalanza = ConfigBalanza()
    # Lenguaje ESC/POS (tickets)
    impresora_tickets: ConfigImpresora = ConfigImpresora()
    # Lenguaje TSPL (etiquetas). En la fase 1 (ADR-062) es la misma XP-365B con el rollo de etiquetas
    impresora_etiquetas: ConfigImpresora = ConfigImpresora(ancho_mm=50, alto_mm=25)
    # Lo que va arriba del ticket. Nunca va en el repo: está en este archivo, en la carpeta de datos
    nombre_en_ticket: str = "Mi Puestito"
    # Al pie del ticket, p. ej. "Pedidos por WhatsApp: 999 999 999". Lo escribe el dueño en
    # «Equipos y ticket»; vive aquí (carpeta de datos), nunca en el repo
    mensaje_en_ticket: str = ""
    # Lo que escribió cada negocio en «Equipos y ticket». Manda sobre los dos de arriba (que
    # quedan como valor por defecto del archivo). Así la práctica no cambia el ticket del
    # negocio real, y reiniciar la práctica borra solo lo suyo
    tickets: dict[str, TextoTicket] = {}

    def ancho_ticket(self, proyecto: str) -> int:
        texto = self.tickets.get(proyecto)
        return (texto.ancho_mm if texto else None) or self.impresora_tickets.ancho_mm

    def texto_ticket(self, proyecto: str) -> TextoTicket:
        return self.tickets.get(proyecto) or TextoTicket(
            nombre=self.nombre_en_ticket, mensaje=self.mensaje_en_ticket
        )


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


def _leer_crudo() -> dict:
    ruta = ruta_config()
    if not ruta.exists():
        return {}
    try:
        crudo = json.loads(ruta.read_text(encoding="utf-8"))
    except ValueError:
        return {}  # mal escrito: se rehace con lo que se sabe
    return crudo if isinstance(crudo, dict) else {}


def guardar_ticket(
    proyecto: str, nombre: str, mensaje: str, ancho_mm: int, *, es_real: bool
) -> ConfigPerifericos:
    """Guarda lo que dice el ticket de ese negocio y el ancho del rollo; lo demás queda igual.

    El rollo es de la impresora del equipo: solo un negocio real lo cambia. La práctica guarda
    su ancho aparte (y el reinicio lo olvida), así no cambia el rollo del negocio de verdad.
    """
    actual = _leer_crudo()
    texto: dict = {"nombre": nombre, "mensaje": mensaje}
    if es_real:
        actual.setdefault("impresora_tickets", {})["ancho_mm"] = ancho_mm
    else:
        texto["ancho_mm"] = ancho_mm
    actual.setdefault("tickets", {})[proyecto] = texto
    return _escribir(actual)


def olvidar_ticket(proyecto: str) -> None:
    """Al reiniciar la práctica: el ticket de ese negocio vuelve al del archivo."""
    actual = _leer_crudo()
    if proyecto in actual.get("tickets", {}):
        del actual["tickets"][proyecto]
        _escribir(actual)


def _escribir(actual: dict) -> ConfigPerifericos:
    ruta = ruta_config()
    nueva = ConfigPerifericos.model_validate(actual)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_suffix(".json.tmp")
    temporal.write_text(json.dumps(actual, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporal, ruta)  # nunca queda a medio escribir
    return nueva
