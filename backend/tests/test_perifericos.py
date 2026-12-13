"""Balanza e impresoras del puesto (ADR-057, ADR-062, D-39, D-44, D-47).

Sin equipos reales: la impresora escribe en un archivo y la balanza es simulada, o se
le pasa el texto que enviaría por el puerto serie.
"""

import json
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

import rutas
from main import app
from modules.perifericos import balanza, escpos, tspl
from modules.perifericos.config import ConfigBalanza
from seguridad import crear_token


def cabeceras(usuario: str, rol: str) -> dict:
    return {"Authorization": f"Bearer {crear_token('demo', usuario, rol)}"}


VENDE = cabeceras("demo-vende", "vendedor")
DUENO = cabeceras("demo", "dueno")


@pytest.fixture()
def http():
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture()
def equipos(tmp_path):
    """Balanza simulada e impresoras que escriben en una carpeta temporal."""
    ruta = rutas.directorio_datos() / "perifericos.json"
    ruta.write_text(json.dumps({
        "nombre_en_ticket": "Puesto de prueba",
        "balanza": {"tipo": "simulada", "peso_simulado": "1.250"},
        "impresora_tickets": {"tipo": "archivo", "ruta": str(tmp_path / "tickets")},
        "impresora_etiquetas": {"tipo": "archivo", "ruta": str(tmp_path / "etiquetas"), "ancho_mm": 50},
    }))
    yield tmp_path
    ruta.unlink()


def impreso(carpeta: Path) -> bytes:
    archivos = sorted(carpeta.iterdir())
    assert len(archivos) == 1
    return archivos[0].read_bytes()


def test_sin_equipos_la_app_sigue_y_lo_dice(http):
    estado = http.get("/api/perifericos/estado", headers=VENDE).json()
    assert estado["balanza"]["conectada"] is False and estado["impresora_tickets"]["conectada"] is False
    r = http.get("/api/perifericos/balanza/peso", headers=VENDE)
    assert r.status_code == 503 and "balanza" in r.json()["detail"]


def test_el_peso_de_la_balanza_es_una_sugerencia(http, equipos):
    r = http.get("/api/perifericos/balanza/peso", headers=VENDE)
    assert r.status_code == 200 and r.json() == {"kilos": "1.250", "estable": True}


@pytest.mark.parametrize(
    ("enviado", "kilos", "estable"),
    [
        ("ST,GS,+  0.755kg\r\n", "0.755", True),
        ("US,GS,+  0.700kg\r\nST,GS,+  0.705kg\r\n", "0.705", True),
        ("US,GS,+  0.300kg\r\n", "0.300", False),
        ("  1,250 kg\n", "1.250", True),
    ],
)
def test_interpreta_lo_que_envia_la_balanza(enviado, kilos, estable):
    lectura = balanza.interpretar(enviado, ConfigBalanza(tipo="serial"))
    assert (str(lectura.kilos), lectura.estable) == (kilos, estable)


def test_sin_peso_en_el_texto_no_inventa_uno():
    assert balanza.interpretar("ERR\r\n", ConfigBalanza(tipo="serial")) is None


def vender_y_cobrar(api) -> str:
    venta = str(uuid4())
    assert api.post("/api/ventas/", json={"uuid": venta, "tipo": "orden_activa"}, headers=VENDE).status_code == 201
    api.post(f"/api/ventas/{venta}/items", headers=VENDE, json={
        "uuid": str(uuid4()), "nombre_producto": "Arroz Costeño", "cantidad": "1.250 kg", "monto": "5.00",
    })
    return venta


def test_ticket_de_una_venta_cobrada(http, equipos):
    venta = vender_y_cobrar(http)
    r = http.post(f"/api/perifericos/tickets/{venta}", headers=VENDE)
    assert r.status_code == 409  # sigue abierta
    assert http.post(
        f"/api/ventas/{venta}/cobrar",
        json={"uuid": str(uuid4()), "metodo_pago": "yape_plin"},
        headers=VENDE,
    ).status_code == 200
    assert http.post(f"/api/perifericos/tickets/{venta}", headers=VENDE).status_code == 200
    ticket = impreso(equipos / "tickets")
    texto = ticket.decode("cp850")
    assert "Puesto de prueba" in texto and "Arroz Costeño 1.250 kg" in texto and "S/ 5.00" in texto
    assert "Yape / Plin" in texto and escpos.AVISO_LEGAL in texto
    assert ticket.startswith(escpos.INICIAR) and ticket.endswith(escpos.CORTAR)


def test_ticket_de_una_venta_que_aun_no_llega(http, equipos):
    assert http.post(f"/api/perifericos/tickets/{uuid4()}", headers=VENDE).status_code == 404


def test_las_etiquetas_llevan_el_codigo_fijo_en_el_qr(http, equipos):
    puesto = next(u for u in http.get("/api/inventario/ubicaciones", headers=DUENO).json() if u["nivel"] == "puesto")
    estante = http.post("/api/inventario/ubicaciones", headers=DUENO, json={
        "uuid": str(uuid4()), "nivel": "estante", "nombre": "Menestras", "padre_uuid": puesto["uuid"],
    }).json()
    cuerpo = {"ubicaciones": [estante["uuid"]], "copias": 2}
    assert http.post("/api/perifericos/etiquetas", json=cuerpo, headers=VENDE).status_code == 403
    r = http.post("/api/perifericos/etiquetas", json=cuerpo, headers=DUENO)
    assert r.status_code == 200 and r.json()["mensaje"] == "2 etiquetas enviadas."
    texto = impreso(equipos / "etiquetas").decode("ascii")
    assert f'"{estante["codigo"]}"' in texto and estante["corto"] in texto and "PRINT 1,2" in texto


def test_las_etiquetas_escriben_sin_tildes():
    datos = tspl.armar_etiquetas([tspl.DatosEtiqueta("MP-UB-0002", "P1-E01", "Azúcar y café (Puesto 1)")])
    assert b"Azucar y cafe" in datos


def test_en_la_red_del_puesto_la_practica_no_imprime(http, equipos, monkeypatch):
    """PIN público 0000: alguien en el Wi-Fi no debe poder gastar el papel de la impresora real."""
    monkeypatch.setenv("MI_PUESTITO_RED", "lan")
    r = http.post(f"/api/perifericos/tickets/{uuid4()}", headers=DUENO)
    assert r.status_code == 403 and "práctica" in r.json()["detail"]
    r = http.post("/api/perifericos/etiquetas", json={"ubicaciones": [str(uuid4())]}, headers=DUENO)
    assert r.status_code == 403
    assert not (equipos / "tickets").exists() and not (equipos / "etiquetas").exists()

    # El negocio real sí imprime en la red del puesto
    anita = {"Authorization": f"Bearer {crear_token('anita')}"}
    lugares = http.get("/api/inventario/ubicaciones", headers=anita)
    puesto = next(u for u in lugares.json() if u["nivel"] == "puesto")
    r = http.post("/api/perifericos/etiquetas", json={"ubicaciones": [puesto["uuid"]]}, headers=anita)
    assert r.status_code == 200


# ---- Equipos y ticket (pedido del owner, 2026-12-12) ----


def test_el_dueno_ve_y_cambia_lo_que_dice_el_ticket(http, equipos):
    assert http.get("/api/perifericos/ticket", headers=VENDE).status_code == 403
    antes = http.get("/api/perifericos/ticket", headers=DUENO).json()
    assert antes["ancho_mm"] == 80 and antes["columnas"] == 48
    nuevo = {"nombre": "Bodega Rosita", "mensaje": "Pedidos por WhatsApp: 999 111 222\nLun a sáb 7 a 21 h", "ancho_mm": 80}
    r = http.patch("/api/perifericos/ticket", json=nuevo, headers=DUENO)
    assert r.status_code == 200
    textos = [renglon["texto"] for renglon in r.json()["vista_previa"]]
    assert textos[0] == "Bodega Rosita" and "Pedidos por WhatsApp: 999 111 222" in textos
    assert escpos.AVISO_LEGAL in textos and all(len(t) <= 48 for t in textos)
    # Lo demás del archivo (balanza, etiquetas) queda igual
    guardado = json.loads((rutas.directorio_datos() / "perifericos.json").read_text(encoding="utf-8"))
    assert guardado["balanza"]["tipo"] == "simulada" and guardado["impresora_etiquetas"]["ancho_mm"] == 50

    # El ticket real lleva el mensaje del pie
    venta = vender_y_cobrar(http)
    http.post(f"/api/ventas/{venta}/cobrar", json={"uuid": str(uuid4()), "metodo_pago": "efectivo"}, headers=VENDE)
    assert http.post(f"/api/perifericos/tickets/{venta}", headers=VENDE).status_code == 200
    assert "999 111 222" in impreso(equipos / "tickets").decode("cp850")


@pytest.mark.parametrize(
    "malo",
    [
        {"nombre": "", "mensaje": ""},
        {"nombre": "Puesto", "mensaje": "una\ndos\ntres"},
        {"nombre": "Puesto\x1b@", "mensaje": ""},
        {"nombre": "Puesto", "mensaje": "", "ancho_mm": 70},
    ],
)
def test_el_ticket_no_acepta_lo_que_la_impresora_no_puede_escribir(http, equipos, malo):
    assert http.patch("/api/perifericos/ticket", json=malo, headers=DUENO).status_code == 422


def test_ticket_de_prueba_y_rollo_de_58(http, equipos):
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Puesto", "mensaje": "", "ancho_mm": 58}, headers=DUENO)
    assert r.json()["columnas"] == 32 and all(len(x["texto"]) <= 32 for x in r.json()["vista_previa"])
    assert http.post("/api/perifericos/ticket/prueba", headers=DUENO).status_code == 200
    assert "EJEMPLO" in impreso(equipos / "tickets").decode("cp850")


def test_en_la_red_del_puesto_la_practica_no_cambia_el_ticket(http, equipos, monkeypatch):
    monkeypatch.setenv("MI_PUESTITO_RED", "lan")
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Otro", "mensaje": ""}, headers=DUENO)
    assert r.status_code == 403


# ---- Re-auditoría Orden 7 (7a, 7b, 7c, 7e, 7g) ----


def test_dos_lineas_llenas_se_guardan_y_lo_imposible_se_explica(http, equipos):
    ochenta = "x" * 80
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Puesto", "mensaje": f"{ochenta}\n{ochenta}"}, headers=DUENO)
    assert r.status_code == 200
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Puesto", "mensaje": "x" * 81}, headers=DUENO)
    assert r.status_code == 422 and "más de 80 letras" in r.text
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Puesto", "mensaje": "Pedidos 📱 999"}, headers=DUENO)
    assert r.status_code == 422 and "no puede escribir" in r.text
    assert http.patch("/api/perifericos/ticket", json={"nombre": "Doña Peña ¡Ñandú!", "mensaje": ""}, headers=DUENO).status_code == 200


def test_la_vista_previa_no_guarda(http, equipos):
    r = http.post("/api/perifericos/ticket/vista", json={"nombre": "Solo mirando", "mensaje": "", "ancho_mm": 58}, headers=DUENO)
    assert r.status_code == 200 and r.json()["vista_previa"][0]["texto"] == "Solo mirando"
    assert http.get("/api/perifericos/ticket", headers=DUENO).json()["nombre"] == "Puesto de prueba"


def test_un_telefono_no_se_parte_en_58_mm():
    renglones = escpos.renglones_ticket(
        escpos.DatosTicket(
            negocio="X", numero="1", momento=__import__("datetime").datetime(2026, 12, 12),
            lineas=[], total=__import__("decimal").Decimal("0"), forma_de_pago="Efectivo",
            mensaje="Pedidos por WhatsApp: 999 111 222",
        ),
        58,
    )
    textos = [r.texto for r in renglones]
    assert "999 111 222" in textos and all(len(t) <= 32 for t in textos)


def test_el_ticket_es_de_cada_negocio_y_la_practica_se_olvida_al_reiniciar(http, equipos):
    http.patch("/api/perifericos/ticket", json={"nombre": "Bodega de práctica", "mensaje": "999"}, headers=DUENO)
    anita = {"Authorization": f"Bearer {crear_token('anita')}"}
    assert http.get("/api/perifericos/ticket", headers=anita).json()["nombre"] == "Puesto de prueba"
    assert http.post("/api/dashboard/demo/reiniciar", headers=DUENO).status_code == 204
    assert http.get("/api/perifericos/ticket", headers=DUENO).json()["nombre"] == "Puesto de prueba"


def test_la_practica_no_cambia_el_rollo_del_negocio_real(http, equipos):
    # Re-auditoría O8 #7: el rollo es de la impresora, uno para todos los negocios del equipo
    r = http.patch("/api/perifericos/ticket", json={"nombre": "Práctica", "mensaje": "", "ancho_mm": 58}, headers=DUENO)
    assert r.json()["ancho_mm"] == 58
    guardado = json.loads((rutas.directorio_datos() / "perifericos.json").read_text(encoding="utf-8"))
    assert guardado["impresora_tickets"].get("ancho_mm", 80) == 80
    anita = {"Authorization": f"Bearer {crear_token('anita')}"}
    assert http.get("/api/perifericos/ticket", headers=anita).json()["ancho_mm"] == 80
    http.post("/api/dashboard/demo/reiniciar", headers=DUENO)
    assert http.get("/api/perifericos/ticket", headers=DUENO).json()["ancho_mm"] == 80
    # El negocio real sí cambia el rollo de la impresora
    http.patch("/api/perifericos/ticket", json={"nombre": "Anita", "mensaje": "", "ancho_mm": 58}, headers=anita)
    guardado = json.loads((rutas.directorio_datos() / "perifericos.json").read_text(encoding="utf-8"))
    assert guardado["impresora_tickets"]["ancho_mm"] == 58


def test_codificar_qr_y_patron_ean13():
    from modules.perifericos.impresion_windows import codificar_qr, patron_ean13

    matriz = codificar_qr("MP-UB-0001")
    assert len(matriz) == 21
    assert all(len(fila) == 21 for fila in matriz)
    # Esquina superior izquierda: buscador 7x7 con borde negro
    assert all(matriz[0][c] for c in range(7))
    assert patron_ean13("2000000000015").startswith("101")
    assert len(patron_ean13("2000000000015")) == 95


def test_impresion_windows_usa_controlador_windows_para_ticket_y_etiquetas(http, monkeypatch):
    from modules.perifericos import impresion_windows

    ruta = rutas.directorio_datos() / "perifericos.json"
    ruta.write_text(
        json.dumps(
            {
                "nombre_en_ticket": "Puesto Windows",
                "impresora_tickets": {"tipo": "windows", "ruta": "Canon G4010 series", "ancho_mm": 58},
                "impresora_etiquetas": {
                    "tipo": "windows",
                    "ruta": "Canon G4010 series",
                    "ancho_mm": 60,
                    "alto_mm": 30,
                },
            }
        ),
        encoding="utf-8",
    )
    llamadas = []
    monkeypatch.setattr(
        impresion_windows,
        "imprimir_ticket_windows",
        lambda renglones, ancho_mm, impresora=None: llamadas.append(
            ("ticket", ancho_mm, impresora, len(renglones))
        )
        or "Canon G4010 series",
    )
    monkeypatch.setattr(
        impresion_windows,
        "imprimir_etiquetas_windows",
        lambda etiquetas, ancho_mm=60, alto_mm=30, copias=1, impresora=None: llamadas.append(
            ("etiquetas", len(etiquetas), ancho_mm, alto_mm, copias, impresora)
        )
        or "Canon G4010 series",
    )
    try:
        r_ticket = http.post("/api/perifericos/ticket/prueba", headers=DUENO)
        assert r_ticket.status_code == 200
        lugares = http.get("/api/inventario/ubicaciones", headers=DUENO).json()
        r_et = http.post(
            "/api/perifericos/etiquetas",
            json={"ubicaciones": [lugares[0]["uuid"]], "copias": 2},
            headers=DUENO,
        )
        assert r_et.status_code == 200
        assert llamadas[0][0:3] == ("ticket", 58, "Canon G4010 series")
        assert llamadas[1] == ("etiquetas", 1, 60, 30, 2, "Canon G4010 series")
    finally:
        ruta.unlink()
