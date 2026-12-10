"""Etiquetas de estante y de puesto en TSPL (Xprinter XP-365B en modo etiqueta, ADR-062).

El QR lleva solo el código fijo (`MP-UB-0003`, ADR-060); el texto es para personas.
TSPL imprime con sus fuentes internas, que no traen tildes: se escriben sin ellas.
"""

import unicodedata
from dataclasses import dataclass

PUNTOS_POR_MM = 8  # 203 dpi, la resolución de la XP-365B


@dataclass
class DatosEtiqueta:
    codigo: str  # lo que lleva el QR
    corto: str  # "P1-E03"
    nombre: str  # "Arroces (Puesto 1)"


def _sin_tildes(texto: str) -> str:
    plano = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return plano.replace('"', "'")


def armar_etiquetas(
    etiquetas: list[DatosEtiqueta], ancho_mm: int = 50, alto_mm: int = 25, copias: int = 1
) -> bytes:
    """Una etiqueta por lugar: QR a la izquierda; código corto grande y nombre a la derecha."""
    lado_qr = min(alto_mm - 4, ancho_mm // 2)  # mm
    celda = max(3, lado_qr * PUNTOS_POR_MM // 25)  # un QR versión 2 tiene 25 módulos
    x_texto = (lado_qr + 4) * PUNTOS_POR_MM
    letras = max(6, (ancho_mm - lado_qr - 6) * PUNTOS_POR_MM // 12)  # fuente "2": 12 puntos de ancho
    lineas = [f"SIZE {ancho_mm} mm,{alto_mm} mm", "GAP 2 mm,0 mm", "DIRECTION 1", "CODEPAGE 850"]
    for etiqueta in etiquetas:
        nombre = _sin_tildes(etiqueta.nombre)
        lineas += [
            "CLS",
            f'QRCODE 16,16,M,{celda},A,0,"{_sin_tildes(etiqueta.codigo)}"',
            f'TEXT {x_texto},16,"4",0,1,1,"{_sin_tildes(etiqueta.corto)}"',
            f'TEXT {x_texto},70,"2",0,1,1,"{nombre[:letras]}"',
            f'TEXT {x_texto},96,"2",0,1,1,"{nombre[letras:letras * 2]}"',
            f'TEXT {x_texto},{alto_mm * PUNTOS_POR_MM - 36},"1",0,1,1,"{_sin_tildes(etiqueta.codigo)}"',
            f"PRINT 1,{copias}",
        ]
    return ("\r\n".join(lineas) + "\r\n").encode("ascii")
