"""Ticket de venta en ESC/POS (impresoras térmicas de 58 y 80 mm, ADR-062).

Solo arma los bytes: quién los envía y adónde está en `transporte.py`. El ticket dice
siempre "No es comprobante de pago" (D-50): hasta que un contador lo confirme, no
puede parecer una boleta.
"""

import re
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
    # Lo que el dueño quiere al pie: "Pedidos por WhatsApp: 999 999 999" (Equipos y ticket)
    mensaje: str | None = None


@dataclass
class Renglon:
    """Una línea del ticket con su estilo: lo mismo sirve para imprimir y para la vista previa."""

    texto: str
    estilo: str = "izquierda"  # titulo · centro · izquierda · negrita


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


def renglones_ticket(datos: DatosTicket, ancho_mm: int = 80) -> list[Renglon]:
    """Qué dice el ticket, línea por línea, en el ancho del rollo."""
    ancho = columnas(ancho_mm)
    raya = "-" * ancho
    renglones = [
        Renglon(datos.negocio[: ancho // 2], "titulo"),  # en letra grande caben la mitad
        Renglon(f"{datos.momento:%d/%m/%Y %H:%M} · N.° {datos.numero}", "centro"),
    ]
    if datos.puesto:
        renglones.append(Renglon(datos.puesto, "centro"))
    renglones.append(Renglon(raya))
    for linea in datos.lineas:
        for parte in _fila(linea.descripcion, _soles(linea.monto), ancho).split("\n"):
            renglones.append(Renglon(parte))
    renglones += [Renglon(raya), Renglon(_fila("TOTAL", _soles(datos.total), ancho), "negrita")]
    renglones.append(Renglon(f"Pago: {datos.forma_de_pago}"))
    if datos.cliente:
        renglones.append(Renglon(f"Cliente: {datos.cliente}"))
    renglones += [Renglon(""), Renglon(AVISO_LEGAL, "centro"), Renglon("¡Gracias por su compra!", "centro")]
    if datos.mensaje:
        for linea in datos.mensaje.splitlines():
            for trozo in _partir(linea.strip(), ancho):
                renglones.append(Renglon(trozo, "centro"))
    return renglones


def _trozos(texto: str) -> list[str]:
    """Palabras, pero un número en grupos ("999 111 222", "(01) 555-1234") va junto."""
    trozos: list[str] = []
    for palabra in texto.split():
        if trozos and _ES_NUMERO.match(palabra) and _ES_NUMERO.match(trozos[-1].split()[-1]):
            trozos[-1] += " " + palabra
        else:
            trozos.append(palabra)
    return trozos


_ES_NUMERO = re.compile(r"^[\d()+\-.]*\d[\d()+\-.]*$")


def _partir(texto: str, ancho: int) -> list[str]:
    """Parte un texto en líneas del ancho del rollo, sin cortar palabras ni números si se puede."""
    lineas: list[str] = []
    actual = ""
    for palabra in _trozos(texto):
        if actual and len(actual) + 1 + len(palabra) > ancho:
            lineas.append(actual)
            actual = ""
        while len(palabra) > ancho:
            lineas.append(palabra[:ancho])
            palabra = palabra[ancho:]
        actual = f"{actual} {palabra}".strip()
    if actual:
        lineas.append(actual)
    return lineas


_ESTILO = {
    "titulo": CENTRO + NEGRITA_SI + GRANDE,
    "centro": CENTRO + NEGRITA_NO + NORMAL,
    "izquierda": IZQUIERDA + NEGRITA_NO + NORMAL,
    "negrita": IZQUIERDA + NEGRITA_SI + NORMAL,
}


def armar_ticket(datos: DatosTicket, ancho_mm: int = 80) -> bytes:
    partes = [INICIAR, TABLA_PC850]
    for renglon in renglones_ticket(datos, ancho_mm):
        partes += [_ESTILO[renglon.estilo], _texto(renglon.texto + "\n")]
    partes += [NEGRITA_NO, NORMAL, _texto("\n\n"), CORTAR]
    return b"".join(partes)
