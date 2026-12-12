from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator

# Igual que en los demás módulos: no se importa de otro para no depender de él
Uuid = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F-]{36}$")]


class EstadoEquipo(BaseModel):
    conectada: bool
    tipo: str


class EstadoPerifericos(BaseModel):
    """Qué botones mostrar: sin balanza no aparece «Usar el peso de la balanza»."""

    balanza: EstadoEquipo
    impresora_tickets: EstadoEquipo
    impresora_etiquetas: EstadoEquipo
    error_de_configuracion: str | None = None


class PesoSalida(BaseModel):
    kilos: Decimal
    estable: bool


class ImpresionSalida(BaseModel):
    impreso: bool
    mensaje: str


class EtiquetasEntrada(BaseModel):
    ubicaciones: Annotated[list[Uuid], Field(min_length=1, max_length=100)]
    copias: int = Field(1, ge=1, le=5)


MAX_LINEA_PIE = 80


def _imprimible(texto: str) -> str:
    """Solo lo que la impresora térmica sabe escribir (tabla PC850: letras, tildes, ñ, signos)."""
    for caracter in texto:
        if ord(caracter) < 32 or ord(caracter) == 127:
            raise ValueError("Tiene un carácter invisible que la impresora no puede escribir.")
        try:
            caracter.encode("cp850")
        except UnicodeEncodeError:
            raise ValueError(
                f"La impresora no puede escribir «{caracter}»: usa solo letras, números y signos."
            ) from None
    return texto


class TicketEntrada(BaseModel):
    """Lo que el dueño escribe en «Equipos y ticket»."""

    nombre: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    # Hasta dos líneas (Enter entre ellas), p. ej. el WhatsApp y el horario
    mensaje: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2 * MAX_LINEA_PIE + 1)] = ""
    ancho_mm: Literal[58, 80] = 80

    @field_validator("nombre")
    @classmethod
    def _nombre_imprimible(cls, nombre: str) -> str:
        return _imprimible(nombre)

    @field_validator("mensaje")
    @classmethod
    def _dos_lineas_imprimibles(cls, mensaje: str) -> str:
        lineas = [linea.strip() for linea in mensaje.splitlines() if linea.strip()]
        if len(lineas) > 2:
            raise ValueError("El mensaje del pie lleva hasta 2 líneas.")
        for numero, linea in enumerate(lineas, start=1):
            if len(linea) > MAX_LINEA_PIE:
                raise ValueError(f"La línea {numero} del pie tiene más de {MAX_LINEA_PIE} letras: acórtala.")
            _imprimible(linea)
        return "\n".join(lineas)


class RenglonSalida(BaseModel):
    texto: str
    estilo: Literal["titulo", "centro", "izquierda", "negrita"]


class TicketSalida(BaseModel):
    nombre: str
    mensaje: str
    ancho_mm: int
    columnas: int
    impresora: str  # ninguna · archivo · dispositivo
    vista_previa: list[RenglonSalida]
