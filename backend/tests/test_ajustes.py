"""Tests del módulo Ajustes: umbral de confirmación y tope de venta rápida."""

import pytest
from fastapi.testclient import TestClient

from main import app


@pytest.fixture()
def api(cabeceras_anita):
    with TestClient(app) as cliente_http:
        cliente_http.headers.update(cabeceras_anita)
        yield cliente_http


def test_los_ajustes_arrancan_con_valores_por_defecto(api):
    """Default: umbral S/ 100.00, tope S/ 500.00 (orden 11 paso 3)."""
    respuesta = api.get("/api/ajustes")
    assert respuesta.status_code == 200, respuesta.text
    datos = respuesta.json()
    assert datos["proyecto_uuid"] == "anita"
    assert datos["umbral_confirmacion_cobro"] == "100.00"
    assert datos["tope_venta_rapida"] == "500.00"


def test_el_dueno_puede_cambiar_los_ajustes(api):
    respuesta = api.patch(
        "/api/ajustes", json={"umbral_confirmacion_cobro": "250.50", "tope_venta_rapida": "900.00"}
    )
    assert respuesta.status_code == 200, respuesta.text
    datos = respuesta.json()
    assert datos["umbral_confirmacion_cobro"] == "250.50"
    assert datos["tope_venta_rapida"] == "900.00"

    # Queda guardado en el servidor
    assert api.get("/api/ajustes").json()["umbral_confirmacion_cobro"] == "250.50"

    # Y se puede volver al valor por defecto
    respuesta = api.patch(
        "/api/ajustes", json={"umbral_confirmacion_cobro": "100.00", "tope_venta_rapida": "500.00"}
    )
    assert respuesta.json()["umbral_confirmacion_cobro"] == "100.00"


@pytest.mark.parametrize(
    ("campo", "valor"),
    [("umbral_confirmacion_cobro", "-5.00"), ("tope_venta_rapida", "-1.00")],
)
def test_un_monto_negativo_se_rechaza(api, campo, valor):
    cuerpo = {"umbral_confirmacion_cobro": "100.00", "tope_venta_rapida": "500.00", campo: valor}
    assert api.patch("/api/ajustes", json=cuerpo).status_code == 422


def test_quien_no_es_dueno_no_cambia_los_ajustes(cliente_vende):
    respuesta = cliente_vende.patch(
        "/api/ajustes", json={"umbral_confirmacion_cobro": "1.00", "tope_venta_rapida": "1.00"}
    )
    assert respuesta.status_code == 403
    # Y tampoco los ve: la configuración es del dueño
    assert cliente_vende.get("/api/ajustes").status_code == 403
