"""Guía por voz para regularizaciones pendientes (inventario, negativos y ventas rápidas).

Responde sin necesidad de llamar al modelo cuando el operador pregunta qué tiene
pendiente de regularizar o cómo regularizarlo, y arma frases pensadas para
leerse en voz alta (sin corchetes, guiones ni símbolos).
"""

import re

from ia.acciones import APARTADOS, resaltar_ahora

_PIDE_REGULARIZAR = re.compile(
    r"(?:"
    r"\bregulariz\w*|"
    r"\bpendientes?\s+de\s+(?:inventariar|regularizar|ubicar|completar)|"
    r"\bfalt[ao]\s+(?:inventariar|ubicar|regularizar)|"
    r"\b(?:stock|inventario|productos?)\s+en?\s*negativ[oa]s?|"
    r"\bventas?\s+r[aá]pidas?\s+(?:por\s+completar|pendientes?)|"
    r"\bqu[eé]\s+tengo\s+pendiente\b"
    r")",
    re.IGNORECASE,
)


def pide_regularizar(mensaje: str) -> bool:
    """Devuelve True si el operador pregunta por sus regularizaciones o cómo hacerlas."""
    return bool(_PIDE_REGULARIZAR.search(mensaje or ""))


def _resaltar_secundario(apartado: str) -> dict:
    pantalla, nombre = APARTADOS[apartado]
    return {
        "tipo": "resaltar",
        "pantalla": pantalla,
        "apartado": apartado,
        "etiqueta": f"Ver {nombre} en {pantalla.capitalize()}",
        "automatica": False,
    }


def _tiene_algo(pendientes: dict) -> bool:
    return any(
        pendientes.get(clave)
        for clave in (
            "productos_por_inventariar",
            "negativos_con_pedido",
            "negativos_sin_pedido",
            "ventas_rapidas_por_completar",
        )
    )


def construir_resumen_voz(pendientes: dict, es_gestor: bool) -> tuple[str, list[dict]]:
    """Arma el texto hablado paso a paso y las acciones de UI para regularizar."""
    if not _tiene_algo(pendientes):
        return (
            "Por ahora no tienes nada pendiente de regularizar. "
            "Tu inventario y tus ventas rápidas están al día.",
            [],
        )

    partes: list[str] = []
    acciones: list[dict] = []

    def agregar_accion(apartado: str) -> None:
        if not acciones:
            acciones.append(resaltar_ahora(apartado))
        elif all(a.get("apartado") != apartado for a in acciones):
            acciones.append(_resaltar_secundario(apartado))

    por_inv = pendientes.get("productos_por_inventariar", []) if es_gestor else []
    neg_pedido = pendientes.get("negativos_con_pedido", []) if es_gestor else []
    neg_sin = pendientes.get("negativos_sin_pedido", []) if es_gestor else []
    rapidas = pendientes.get("ventas_rapidas_por_completar", [])

    if por_inv:
        n = len(por_inv)
        primero = por_inv[0]
        texto_cant = (
            f" de {primero['cantidad_sugerida']}" if primero.get("cantidad_sugerida") else ""
        )
        sust = "producto por inventariar" if n == 1 else "productos por inventariar"
        partes.append(
            f"Tienes {n} {sust}, empezando por {primero['nombre']}{texto_cant} "
            f"de {primero['proveedor']}. "
            "Para regularizarlo, abre Productos y entra a Pendientes de inventariar, "
            "escanea o elige el stand donde lo guardas, confirma la cantidad y anota "
            "si vino algún regalo o yapa."
        )
        agregar_accion("inventario.pendientes")

    if neg_pedido:
        primero = neg_pedido[0]
        if primero.get("estado_pedido") == "pendiente_inventariar":
            partes.append(
                f"{primero['producto']} está en negativo ({primero['stock']}) y coincide "
                f"con el pedido de {primero['proveedor']} ya recibido. Asócialo en "
                "Pendientes de inventariar para regularizar ese negativo."
            )
            agregar_accion("inventario.pendientes")
        else:
            partes.append(
                f"{primero['producto']} está en negativo ({primero['stock']}) y tienes "
                f"un pedido cercano de {primero['proveedor']}. Si ya llegó, recíbelo "
                "en Compras y luego ubícalo en su stand."
            )
            agregar_accion("compras.nuevo-pedido")

    if neg_sin:
        nombres = ", ".join(item["producto"] for item in neg_sin[:3])
        partes.append(
            f"También tienes stock negativo sin pedido cercano en {nombres}. "
            "En Productos, búscalo y usa Contar lo que hay para registrar cuánto hay en físico."
        )
        agregar_accion("inventario.buscar")

    if rapidas:
        n = len(rapidas)
        sust = "venta rápida por completar" if n == 1 else "ventas rápidas por completar"
        monto = rapidas[0]["monto"]
        partes.append(
            f"Tienes {n} {sust}, la más reciente de {monto} soles. "
            "En Ventas, toca Por completar para indicar qué productos llevó el cliente."
        )
        agregar_accion("ventas.rapidas")

    return " ".join(partes), acciones[:3]
