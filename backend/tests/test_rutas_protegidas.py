"""Toda ruta de la API decide quién entra (Orden 8, punto 1).

Se recorren TODAS las rutas montadas (las de cada módulo y las del propio main), así una ruta nueva
entra sola en la revisión. Dos reglas:

1. Sin sesión, toda ruta /api responde 401, salvo las de `ABIERTAS`.
2. Una ruta que escribe (POST, PUT, PATCH, DELETE) responde 403 a la cuenta de práctica con el rol más
   bajo («Vende»), salvo las de `CUALQUIER_ROL`, que esa persona necesita para su trabajo.

Agregar una ruta obliga a decidir: protegerla con `exigir_rol` / `solo_gestor` / `solo_dueno`, o anotarla
aquí con el motivo. Las dependencias se resuelven antes de leer el cuerpo, así que estas llamadas no
llegan a ejecutar nada: con cuerpo vacío, una ruta permitida respondería 422 o 404, nunca 401/403.
"""

import re

import pytest
from fastapi.testclient import TestClient

from main import app

# Rutas que responden sin sesión: la puerta de entrada y el estado del programa
ABIERTAS = {
    ("GET", "/api/salud"): "estado del programa para el humo y el Dashboard",
    ("POST", "/api/auth/ingresar"): "es la puerta de entrada",
    ("GET", "/api/auth/cuentas"): "la pantalla de ingreso lista a quién puede entrar (D-69)",
}

# Rutas que escriben y que también usa quien solo vende (rol «Vende»)
CUALQUIER_ROL = {
    ("POST", "/api/ventas/"): "abrir una orden o registrar una venta rápida",
    ("POST", "/api/ventas/{uuid}/items"): "agregar productos a la orden",
    ("DELETE", "/api/ventas/{uuid}/items/{item_uuid}"): "quitar un producto de la orden",
    ("POST", "/api/ventas/{uuid}/cobrar"): "cobrar",
    ("POST", "/api/ventas/{uuid}/anular_cobro"): "deshacer un cobro (Deshacer 10 s, Orden 11)",
    ("POST", "/api/ventas/{uuid}/fiar"): "dejar al fiado",
    ("POST", "/api/ventas/{uuid}/formalizar"): "completar el detalle de una venta rápida",
    ("DELETE", "/api/ventas/{uuid}"): "anular una orden abierta y vacía",
    ("POST", "/api/ventas/clientes"): "anotar un cliente nuevo al fiar",
    ("PATCH", "/api/ventas/clientes/{uuid}"): "corregir el nombre o el teléfono de un cliente en Fiados",
    ("POST", "/api/ventas/abonos"): "anotar lo que paga un cliente",
    ("POST", "/api/gastos"): "anotar un gasto del día",
    ("DELETE", "/api/gastos/{uuid}"): "corregir un gasto mal anotado (Deshacer)",
    ("POST", "/api/caja/apertura"): "abrir la caja del día",
    ("POST", "/api/avisos/al-dueno"): "avisarle algo al dueño",
    ("POST", "/api/avisos/{uuid}/leido"): "marcar un aviso como visto",
    ("POST", "/api/perifericos/tickets/{venta_uuid}"): "imprimir el ticket de una venta",
    ("POST", "/api/asistente/preguntar"): "hablar con el Asistente",
    ("POST", "/api/asistente/hablar"): "escuchar la respuesta del Asistente en voz",
    ("POST", "/api/asistente/valoracion"): "decir si una respuesta le sirvió",
    ("DELETE", "/api/asistente/memoria/{uuid}"): "pedirle al Asistente que olvide algo",
    ("DELETE", "/api/asistente/memoria"): "pedirle al Asistente que olvide todo lo del negocio",
}

ESCRITURA = {"POST", "PUT", "PATCH", "DELETE"}


def _rutas_de_la_api() -> list[tuple[str, str]]:
    """(método, ruta) de cada operación /api que publica la aplicación."""
    rutas = []
    for ruta, operaciones in app.openapi()["paths"].items():
        if ruta.startswith("/api"):
            rutas.extend((metodo.upper(), ruta) for metodo in operaciones)
    return sorted(rutas)


def _con_valores(ruta: str) -> str:
    return re.sub(r"\{[^}]+\}", "x", ruta)


@pytest.fixture(scope="module")
def cliente():
    with TestClient(app) as cliente_http:
        yield cliente_http


@pytest.fixture(scope="module")
def token_de_quien_vende(cliente):
    respuesta = cliente.post("/api/auth/ingresar", json={"nombre_usuario": "demo-vende", "pin": "0000"})
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()["token"]


def test_la_revision_ve_las_rutas_de_todos_los_modulos():
    """Si el recorrido dejara de ver rutas, los demás tests pasarían sin revisar nada."""
    prefijos = {ruta.split("/")[2] for _, ruta in _rutas_de_la_api()}
    assert {"auth", "ventas", "inventario", "compras", "caja", "gastos", "asistente"} <= prefijos


def test_las_listas_no_nombran_rutas_que_ya_no_existen():
    existentes = set(_rutas_de_la_api())
    sobran = (set(ABIERTAS) | set(CUALQUIER_ROL)) - existentes
    assert not sobran, f"Quita de las listas estas rutas, ya no existen: {sorted(sobran)}"


@pytest.mark.parametrize(("metodo", "ruta"), [r for r in _rutas_de_la_api() if r not in ABIERTAS])
def test_sin_sesion_no_entra(cliente, metodo, ruta):
    respuesta = cliente.request(metodo, _con_valores(ruta))
    assert respuesta.status_code == 401, (
        f"{metodo} {ruta} responde {respuesta.status_code} sin sesión. Protégela con una dependencia de "
        "seguridad.py (cuenta_autenticada, exigir_rol…) o, si debe ser pública, agrégala a ABIERTAS "
        "con el motivo."
    )


@pytest.mark.parametrize(
    ("metodo", "ruta"),
    [r for r in _rutas_de_la_api() if r[0] in ESCRITURA and r not in ABIERTAS and r not in CUALQUIER_ROL],
)
def test_quien_solo_vende_no_escribe_fuera_de_su_trabajo(cliente, token_de_quien_vende, metodo, ruta):
    respuesta = cliente.request(
        metodo, _con_valores(ruta), headers={"Authorization": f"Bearer {token_de_quien_vende}"}
    )
    assert respuesta.status_code == 403, (
        f"{metodo} {ruta} deja pasar al rol «Vende» ({respuesta.status_code}). Exige un rol con "
        "exigir_rol / solo_gestor / solo_dueno o, si quien vende la necesita, agrégala a CUALQUIER_ROL "
        "con el motivo."
    )
