"""Modo de red del servidor: una sola PC o la red local del puesto (ADR-058, ADR-067).

- `local` (por defecto): el ejecutable de escritorio escucha solo en 127.0.0.1. Nada cambia.
- `lan`: la laptop del puesto atiende a los celulares por el Wi-Fi, **siempre con HTTPS**.
  El celular solo instala la app, guarda datos sin red y usa la cámara si la página es
  segura; `http://192.168.x.x` no lo es.

En modo LAN el servidor no arranca si falta algo (nombre, certificado, llave) o si el
certificado venció o no cubre el nombre del puesto: mejor no abrir que abrir inseguro.
El certificado lo pide y renueva la laptop con Let's Encrypt (scripts/puesto/).

Variables (en `/etc/mi-puestito/puesto.env` en la laptop):
    MI_PUESTITO_RED          local | lan
    MI_PUESTITO_NOMBRE       nombre del puesto, p. ej. puesto.midominio.pe (nunca una IP)
    MI_PUESTITO_PUERTO       443 por defecto
    MI_PUESTITO_ESCUCHA      0.0.0.0 por defecto (todas las interfaces de la laptop)
    MI_PUESTITO_CERTIFICADO  por defecto <datos>/tls/puesto.crt (cadena completa)
    MI_PUESTITO_LLAVE        por defecto <datos>/tls/puesto.key (solo la lee el servicio)
"""

from __future__ import annotations

import ipaddress
import os
import ssl
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from fastapi import FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import PlainTextResponse
from starlette.types import ASGIApp, Receive, Scope, Send

import rutas
from seguridad import ConfiguracionInsegura

MODO_LOCAL = "local"
MODO_LAN = "lan"
MODOS = (MODO_LOCAL, MODO_LAN)

PUERTO_LAN = 443
# En modo LAN escuchar en la red es justamente el punto
ESCUCHA_LAN = "0.0.0.0"

# ADR-067: lego renueva a 2/3 de la vida del certificado (≈ 30 días antes con 90 días de
# vida). Si faltan 10 y no renovó, algo falla (sin internet, token del DNS vencido): el
# dueño lo ve en la app con tiempo para arreglarlo.
DIAS_AVISO_CERTIFICADO = 10

# El servidor también se consulta a sí mismo (prueba de salud en la laptop)
NOMBRES_LOCALES = ("localhost", "127.0.0.1")

# Cabeceras de seguridad que solo tienen sentido sobre HTTPS (modo LAN)
CABECERAS_SEGURIDAD = {
    # Un año: el nombre del puesto nunca vuelve a HTTP. Sin includeSubDomains: el
    # dominio puede tener otros usos que no son del puesto.
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    # Cámara (QR y códigos de barra, D-67) y micrófono (dictado al Asistente, ADR-049/ADR-073)
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=()",
}


class ConfiguracionDeRed(ConfiguracionInsegura):
    """El modo LAN está mal configurado: el servidor no arranca y dice qué falta."""


@dataclass(frozen=True)
class ConfigRed:
    modo: str
    nombre: str
    puerto: int
    escucha: str
    certificado: Path
    llave: Path

    @property
    def es_lan(self) -> bool:
        return self.modo == MODO_LAN


@dataclass(frozen=True)
class InfoCertificado:
    vence: datetime
    nombres: tuple[str, ...]

    def dias_para_vencer(self, ahora: datetime | None = None) -> int:
        """Días enteros que le quedan (negativo si ya venció)."""
        momento = ahora or datetime.now(UTC)
        return (self.vence - momento).days


def leer_config(entorno: Mapping[str, str] | None = None) -> ConfigRed:
    """Lee la configuración de red de las variables de entorno.

    Un modo desconocido es un error (no se adivina): "LAN", " lan " y "lan" valen igual.
    """
    variables = os.environ if entorno is None else entorno
    modo = (variables.get("MI_PUESTITO_RED") or MODO_LOCAL).strip().lower()
    if modo not in MODOS:
        raise ConfiguracionDeRed(
            f"MI_PUESTITO_RED='{modo}' no existe. Usa 'local' (una sola PC) o 'lan' (red del puesto)."
        )
    texto_puerto = (variables.get("MI_PUESTITO_PUERTO") or str(PUERTO_LAN)).strip()
    try:
        puerto = int(texto_puerto)
    except ValueError as error:
        raise ConfiguracionDeRed(f"MI_PUESTITO_PUERTO='{texto_puerto}' no es un número.") from error
    if not 0 < puerto <= 65535:
        raise ConfiguracionDeRed(f"MI_PUESTITO_PUERTO={puerto} está fuera de rango (1 a 65535).")

    carpeta_tls = rutas.directorio_datos() / "tls"
    return ConfigRed(
        modo=modo,
        nombre=(variables.get("MI_PUESTITO_NOMBRE") or "").strip().lower().rstrip("."),
        puerto=puerto,
        escucha=(variables.get("MI_PUESTITO_ESCUCHA") or ESCUCHA_LAN).strip(),
        certificado=Path(variables.get("MI_PUESTITO_CERTIFICADO") or carpeta_tls / "puesto.crt"),
        llave=Path(variables.get("MI_PUESTITO_LLAVE") or carpeta_tls / "puesto.key"),
    )


def leer_certificado(ruta: Path) -> InfoCertificado:
    """Vencimiento y nombres (SAN) del primer certificado del archivo (el del puesto)."""
    from cryptography import x509

    datos = ruta.read_bytes()
    certificado = x509.load_pem_x509_certificate(datos)
    try:
        san = certificado.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        nombres = tuple(n.lower() for n in san.value.get_values_for_type(x509.DNSName))
    except x509.ExtensionNotFound:
        nombres = ()
    return InfoCertificado(vence=certificado.not_valid_after_utc, nombres=nombres)


def nombre_cubierto(nombre: str, nombres_del_certificado: tuple[str, ...]) -> bool:
    """¿El certificado sirve para este nombre? Comodín solo de una etiqueta (*.dominio.pe)."""
    nombre = nombre.lower()
    for permitido in nombres_del_certificado:
        if permitido == nombre:
            return True
        if permitido.startswith("*."):
            sufijo = permitido[1:]  # ".dominio.pe"
            primera, _, resto = nombre.partition(".")
            if primera and "." + resto == sufijo:
                return True
    return False


def _es_ip(texto: str) -> bool:
    try:
        ipaddress.ip_address(texto)
        return True
    except ValueError:
        return False


def validar(config: ConfigRed, ahora: datetime | None = None) -> InfoCertificado | None:
    """En modo LAN revisa todo antes de abrir el puerto; en local no hace nada.

    Lanza ConfiguracionDeRed con un mensaje en palabras que el dueño (o quien lo ayude)
    puede seguir.
    """
    if not config.es_lan:
        return None
    if not config.nombre:
        raise ConfiguracionDeRed(
            "Falta MI_PUESTITO_NOMBRE: el nombre del puesto (p. ej. puesto.midominio.pe)."
        )
    if _es_ip(config.nombre):
        raise ConfiguracionDeRed(
            "MI_PUESTITO_NOMBRE debe ser un nombre, no una IP: el certificado gratuito y la "
            "instalación de la app en el celular necesitan un nombre."
        )
    try:
        for ruta, que in ((config.certificado, "el certificado"), (config.llave, "la llave")):
            if not ruta.is_file():
                raise ConfiguracionDeRed(
                    f"No encuentro {que} en {ruta}. Pídelo con scripts/puesto/certificado.sh pedir."
                )
        # La llave privada es solo del servicio: si otros usuarios de la laptop pueden leerla,
        # podrían hacerse pasar por el puesto. En Windows no hay permisos POSIX que revisar.
        if sys.platform != "win32" and config.llave.stat().st_mode & 0o077:
            raise ConfiguracionDeRed(
                f"La llave {config.llave} la pueden leer otros usuarios. "
                f"Corrígelo con: chmod 600 {config.llave}"
            )
        info = leer_certificado(config.certificado)
        # Lo mismo que hará uvicorn al arrancar: si la llave no es la del certificado, se dice
        # aquí en palabras (y con código de "mal configurado") en vez de un error de TLS
        ssl.create_default_context(ssl.Purpose.CLIENT_AUTH).load_cert_chain(config.certificado, config.llave)
    except ssl.SSLError as error:
        raise ConfiguracionDeRed(
            f"La llave {config.llave} no corresponde al certificado {config.certificado}: {error.reason}"
        ) from error
    except PermissionError as error:
        raise ConfiguracionDeRed(
            f"El servicio no tiene permiso para leer {error.filename}. El certificado y la llave van en "
            "la carpeta de datos (certificado.sh instalar los deja ahí)."
        ) from error
    except OSError as error:
        raise ConfiguracionDeRed(f"No se pudo leer {error.filename}: {error.strerror}") from error
    except ValueError as error:
        raise ConfiguracionDeRed(f"El certificado {config.certificado} no se puede leer: {error}") from error
    if not nombre_cubierto(config.nombre, info.nombres):
        raise ConfiguracionDeRed(
            f"El certificado es para {', '.join(info.nombres) or 'ningún nombre'}, "
            f"no para {config.nombre}."
        )
    if info.vence <= (ahora or datetime.now(UTC)):
        raise ConfiguracionDeRed(
            f"El certificado venció el {info.vence:%Y-%m-%d}. Conecta la laptop a internet y "
            "renuévalo con scripts/puesto/certificado.sh renovar."
        )
    return info


def estado(config: ConfigRed, ahora: datetime | None = None) -> dict:
    """Lo que /api/salud cuenta de la red: modo y, en LAN, cuánto le queda al certificado.

    Lee el archivo cada vez: tras una renovación se ve el certificado nuevo sin esperar.
    El nombre y el vencimiento no son secretos (están en el propio certificado).
    """
    if not config.es_lan:
        return {
            "modo": config.modo,
            "nombre": None,
            "certificado_vence_en_dias": None,
            "certificado_por_vencer": False,
        }
    try:
        dias: int | None = leer_certificado(config.certificado).dias_para_vencer(ahora)
    except (OSError, ValueError):
        dias = None
    return {
        "modo": config.modo,
        "nombre": config.nombre,
        "certificado_vence_en_dias": dias,
        # Sin poder leerlo también se avisa: el próximo arranque fallaría
        "certificado_por_vencer": dias is None or dias <= DIAS_AVISO_CERTIFICADO,
    }


class SoloHttps:
    """En modo LAN, nada se atiende sin cifrar.

    servidor_puesto.py siempre arranca con TLS, pero alguien podría levantar `main:app` a mano
    con la configuración del puesto (por ejemplo `uvicorn main:app --host 0.0.0.0` para
    depurar): entonces cada PIN y cada fiado viajarían en claro por el Wi-Fi. uvicorn marca
    `scheme="https"` solo cuando el propio servidor tiene TLS (sin `proxy_headers`, una
    cabecera no puede fingirlo).
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket") and scope.get("scheme") not in ("https", "wss"):
            if scope["type"] == "http":
                respuesta = PlainTextResponse(
                    "Mi Puestito en la red del puesto solo responde por HTTPS.", status_code=421
                )
                await respuesta(scope, receive, send)
            return
        await self.app(scope, receive, send)


def aplicar_modo(app: FastAPI, config: ConfigRed) -> None:
    """En modo LAN: solo HTTPS, solo el nombre del puesto y cabeceras de seguridad.

    Atender solo al nombre propio frena el "DNS rebinding": una página cualquiera que el
    celular visite no puede hacerse pasar por el puesto para hablar con la laptop.
    """
    if not config.es_lan:
        return

    @app.middleware("http")
    async def cabeceras_de_seguridad(peticion, siguiente):
        respuesta = await siguiente(peticion)
        for cabecera, valor in CABECERAS_SEGURIDAD.items():
            respuesta.headers.setdefault(cabecera, valor)
        return respuesta

    # Se agregan después para que queden por fuera: un nombre ajeno, o una petición sin
    # cifrar, ni siquiera llegan a la app (el último agregado es el más externo)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[config.nombre, *NOMBRES_LOCALES])
    app.add_middleware(SoloHttps)


def es_red_del_puesto() -> bool:
    """¿Este servidor atiende la red del puesto? Lo consultan módulos que cambian en LAN."""
    try:
        return leer_config().es_lan
    except ConfiguracionDeRed:
        return False
