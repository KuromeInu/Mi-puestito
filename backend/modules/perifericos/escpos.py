"""Ticket de venta en ESC/POS (impresoras térmicas de 58 y 80 mm, ADR-062).

Solo arma los bytes: quién los envía y adónde está en `transporte.py`. El ticket dice
siempre "No es comprobante de pago" (D-50): hasta que un contador lo confirme, no
puede parecer una boleta.
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

ESC, GS = b"\x1b", b"\x1d"
INICIAR = ESC + b"@"
# Tabla de caracteres PC850: tiene ñ y vocales con tilde
TABLA_PC850 = ESC + b"t\x02"
NEGRITA_SI, NEGRITA_NO = ESC + b"E\x01", ESC + b"E\x00"
IZQUIERDA, CENTRO = ESC + b"a\x00", ESC + b"a\x01"
GRANDE, NORMAL = GS + b"!\x11", GS + b"!\x00"
CORTAR = GS + b"V\x42\x03"  # avanza un poco y corta (si la impresora tiene cuchilla)

AVISO_LEGAL = "No es comprobante de pago"


@dataclass
class LineaTicket:
    descripcion: str
    monto: Decimal


@dataclass
class DatosTicket:
    negocio: str
    numero: str  # los primeros caracteres del uuid: sirve para buscar la venta
    momento: datetime  # ya en hora de Lima
    lineas: list[LineaTicket]
    total: Decimal
    forma_de_pago: str  # "Efectivo", "Yape / Plin", "Fiado"
    cliente: str | None = None
    puesto: str | None = None


def columnas(ancho_mm: int) -> int:
    """Caracteres por línea con la fuente normal: 48 en 80 mm, 32 en 58 mm."""
    return 48 if ancho_mm >= 72 else 32


def _texto(texto: str) -> bytes:
    return texto.encode("cp850", errors="replace")


def _soles(monto: Decimal) -> str:
    return f"S/ {monto:,.2f}"


def _fila(izquierda: str, derecha: str, ancho: int) -> str:
    espacio = ancho - len(derecha) - 1
    if len(izquierda) > espacio:
        # El nombre largo va en su propia línea y el monto debajo, a la derecha
        return izquierda[:ancho] + "\n" + derecha.rjust(ancho)
    return izquierda.ljust(espacio) + " " + derecha


def armar_ticket(datos: DatosTicket, ancho_mm: int = 80) -> bytes:
    ancho = columnas(ancho_mm)
    raya = "-" * ancho
    titulo = _texto(datos.negocio[: ancho // 2] + "\n")  # en letra grande caben la mitad
    partes = [INICIAR, TABLA_PC850, CENTRO, NEGRITA_SI, GRANDE, titulo, NORMAL]
    partes += [NEGRITA_NO, _texto(f"{datos.momento:%d/%m/%Y %H:%M} · N.° {datos.numero}\n")]
    if datos.puesto:
        partes.append(_texto(f"{datos.puesto}\n"))
    partes += [IZQUIERDA, _texto(raya + "\n")]
    for linea in datos.lineas:
        partes.append(_texto(_fila(linea.descripcion, _soles(linea.monto), ancho) + "\n"))
    partes.append(_texto(raya + "\n"))
    partes += [NEGRITA_SI, _texto(_fila("TOTAL", _soles(datos.total), ancho) + "\n"), NEGRITA_NO]
    partes.append(_texto(f"Pago: {datos.forma_de_pago}\n"))
    if datos.cliente:
        partes.append(_texto(f"Cliente: {datos.cliente}\n"))
    partes += [CENTRO, _texto("\n" + AVISO_LEGAL + "\n"), _texto("¡Gracias por su compra!\n\n\n"), CORTAR]
    return b"".join(partes)
