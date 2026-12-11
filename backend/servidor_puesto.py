"""Servidor del puesto: la laptop cerrada atiende a los celulares por el Wi-Fi (ADR-056, ADR-058).

Lo arranca el servicio `mi-puestito` de systemd (scripts/puesto/). Siempre con HTTPS:
si falta el certificado, venció o no es del nombre del puesto, **no arranca** y explica
qué falta (mejor un puesto sin servidor que uno que entrega datos sin cifrar).

Para una sola PC sigue estando `escritorio.py`, que escucha solo en 127.0.0.1.

    MI_PUESTITO_RED=lan MI_PUESTITO_NOMBRE=puesto.midominio.pe python servidor_puesto.py
"""

import sys

import uvicorn

import red
from rutas import directorio_datos, directorio_web

# Código de salida para "mal configurado": systemd no reintenta en bucle (RestartPreventExitStatus)
SALIDA_CONFIGURACION = 78  # EX_CONFIG de sysexits.h


def main() -> int:
    try:
        config = red.leer_config()
        if not config.es_lan:
            print(
                "servidor_puesto.py es para la red del puesto: define MI_PUESTITO_RED=lan.\n"
                "Para usar la app en una sola PC, abre escritorio.py.",
                file=sys.stderr,
            )
            return SALIDA_CONFIGURACION
        info = red.validar(config)
    except red.ConfiguracionDeRed as error:
        print(f"Mi Puestito no arrancó: {error}", file=sys.stderr)
        return SALIDA_CONFIGURACION

    if not directorio_web().is_dir():
        print(
            "No se encontró la interfaz. Primero: cd frontend && npm ci && npm run build",
            file=sys.stderr,
        )
        return SALIDA_CONFIGURACION

    # Se importa recién aquí: con la configuración ya revisada, main monta los módulos
    from main import app

    dias = info.dias_para_vencer() if info else None
    print("Mi Puestito · servidor del puesto")
    print(f"  Dirección para los celulares: https://{config.nombre}" + _sufijo_puerto(config.puerto))
    print(f"  Certificado vigente: le quedan {dias} días")
    print(f"  Datos en: {directorio_datos()}")

    uvicorn.run(
        app,
        host=config.escucha,
        port=config.puerto,
        ssl_certfile=str(config.certificado),
        ssl_keyfile=str(config.llave),
        # Nadie se interpone entre el celular y la laptop: no se confía en X-Forwarded-*
        proxy_headers=False,
        server_header=False,
        log_level="warning",
    )
    return 0


def _sufijo_puerto(puerto: int) -> str:
    return "" if puerto == red.PUERTO_LAN else f":{puerto}"


if __name__ == "__main__":
    sys.exit(main())
