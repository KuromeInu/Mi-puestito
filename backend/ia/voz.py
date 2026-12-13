"""Síntesis de voz del Asistente con Piper como proceso aparte (GPL-3.0 aislado).

Piper nunca se importa ni se empaqueta en el proyecto MIT: si está instalado en la laptop
del puesto junto con su modelo ONNX en español, el backend lo invoca por subproceso. Si no
está instalado o falla, el Asistente sigue atendiendo por texto (y el navegador usa su voz).
"""

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

# La voz que eligió el owner (2026-12-12, opción C): es_MX-claude-high, más pausada y expresiva.
# Flags de piper-tts 1.x (el binario de Python, `piper`); el modelo va en MI_PUESTITO_PIPER_MODELO.
VOZ_ELEGIDA = "es_MX-claude-high"
AJUSTES_VOZ = [
    "--length-scale", "1.12",  # ritmo: un poco más pausado que el normal (1.0)
    "--noise-scale", "0.8",  # variación de la voz: más expresiva (0.667 por defecto)
    "--noise-w-scale", "0.9",  # variación del ritmo entre sílabas
    "--sentence-silence", "0.25",  # respiro entre frases
]


class VozNoDisponible(Exception):
    """No hay Piper configurado en esta computadora o no pudo generar el audio."""


def _configuracion() -> tuple[str, Path] | None:
    binario = os.environ.get("MI_PUESTITO_PIPER_BIN", "").strip() or shutil.which("piper")
    modelo_crudo = os.environ.get("MI_PUESTITO_PIPER_MODELO", "").strip()
    if not binario or not modelo_crudo:
        return None
    binario_ok = Path(binario).is_file() or shutil.which(binario) is not None
    modelo = Path(modelo_crudo)
    if not binario_ok or not modelo.is_file():
        return None
    return binario, modelo


def disponible() -> bool:
    """True si Piper y su modelo ONNX están listos en este equipo."""
    return _configuracion() is not None


def precalentar() -> None:
    """Una síntesis corta al arrancar: deja el modelo en la caché del disco y la primera respuesta
    ya no tarda ~5 s (Auditora O11-4: 5,7 s la primera, 1,3 s las demás). Nunca falla."""
    if not disponible():
        return
    try:
        sintetizar("Hola.")
    except VozNoDisponible:
        pass


def sintetizar(texto: str) -> bytes:
    """Genera audio WAV llamando al binario externo de Piper; nunca importa su código."""
    config = _configuracion()
    if config is None:
        raise VozNoDisponible(
            "La voz local (Piper) no está instalada en este equipo. "
            "El Asistente sigue respondiendo en pantalla."
        )
    binario, modelo = config
    archivo = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    ruta = Path(archivo.name)
    archivo.close()
    try:
        try:
            resultado = subprocess.run(
                [binario, "--model", str(modelo), "--output_file", str(ruta), *AJUSTES_VOZ],
                input=texto.encode("utf-8"),
                capture_output=True,
                timeout=15,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise VozNoDisponible("No pude generar la voz en este equipo.") from error
        if resultado.returncode != 0 or not ruta.is_file():
            raise VozNoDisponible("La voz local no pudo leer la respuesta.")
        audio = ruta.read_bytes()
        if not audio:
            raise VozNoDisponible("La voz local devolvió un audio vacío.")
        return audio
    finally:
        ruta.unlink(missing_ok=True)
