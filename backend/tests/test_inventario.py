"""Inventario (ADR-031): libro de movimientos, idempotencia, aislamiento de
módulos y ausencia de condiciones de carrera en el stock."""

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

import eventos
from main import app


def nuevo() -> str:
    return str(uuid4())


@pytest.fixture()
def api(cabeceras_anita):
    with TestClient(app) as cliente_http:
        cliente_http.headers.update(cabeceras_anita)
        yield cliente_http


def crear_producto(api, nombre="Arroz", unidad="kg", stock="10", **extra) -> str:
    uuid = nuevo()
    respuesta = api.post(
        "/api/inventario/productos",
        json={"uuid": uuid, "nombre": nombre, "unidad": unidad, "stock_inicial": stock, **extra},
    )
    assert respuesta.status_code == 201, respuesta.text
    return uuid


def producto(api, uuid) -> dict:
    return next(p for p in api.get("/api/inventario/productos").json() if p["uuid"] == uuid)


def vender(api, producto_uuid, cantidad, monto="1.00", item=None):
    orden = nuevo()
    api.post("/api/ventas/", json={"uuid": orden, "tipo": "orden_activa"})
    return orden, api.post(
        f"/api/ventas/{orden}/items",
        json={
            "uuid": item or nuevo(), "nombre_producto": "Arroz", "monto": monto,
            "producto_uuid": producto_uuid, "cantidad_num": cantidad,
        },
    )


def test_vender_descuenta_del_stock(api):
    arroz = crear_producto(api, stock="10")
    vender(api, arroz, "2.5")
    assert producto(api, arroz)["stock_actual"] == "7.500"


def test_quitar_el_item_devuelve_el_stock(api):
    arroz = crear_producto(api, stock="10")
    item = nuevo()
    orden, _ = vender(api, arroz, "3", item=item)
    api.delete(f"/api/ventas/{orden}/items/{item}")
    assert producto(api, arroz)["stock_actual"] == "10.000"
    motivos = [m["motivo"] for m in api.get(f"/api/inventario/productos/{arroz}/movimientos").json()]
    assert motivos == ["anulacion_venta", "venta", "ajuste"]


def test_reenviar_la_venta_no_descuenta_dos_veces(api):
    arroz = crear_producto(api, stock="10")
    item = nuevo()
    orden, _ = vender(api, arroz, "1", item=item)
    cuerpo = {"uuid": item, "nombre_producto": "Arroz", "monto": "1.00", "producto_uuid": arroz, "cantidad_num": "1"}
    api.post(f"/api/ventas/{orden}/items", json=cuerpo)
    api.post(f"/api/ventas/{orden}/items", json=cuerpo)
    assert producto(api, arroz)["stock_actual"] == "9.000"


def test_vender_mas_de_lo_que_hay_se_guarda_con_aviso(api):
    # La venta ocurrió: el sistema no la rechaza, marca el descuadre
    arroz = crear_producto(api, stock="1")
    _, respuesta = vender(api, arroz, "3")
    assert respuesta.status_code == 201
    assert "cuenta cuánto hay" in respuesta.json()["avisos"][0]
    assert [p["nombre"] for p in api.get("/api/inventario/descuadres").json()] == ["Arroz"]
    assert producto(api, arroz)["descuadre"] is True


def test_el_conteo_fisico_ajusta_contra_el_stock_del_momento(api):
    arroz = crear_producto(api, stock="10")
    vender(api, arroz, "4")
    ajuste = nuevo()
    respuesta = api.post("/api/inventario/ajustes", json={"uuid": ajuste, "producto_uuid": arroz, "contado": "5"})
    assert respuesta.json()["diferencia"] == "-1.000"
    # Reenviar el mismo conteo no vuelve a ajustar
    api.post("/api/inventario/ajustes", json={"uuid": ajuste, "producto_uuid": arroz, "contado": "5"})
    assert producto(api, arroz)["stock_actual"] == "5.000"


def test_merma_y_stock_minimo(api):
    arroz = crear_producto(api, stock="5", stock_minimo="3")
    api.post("/api/inventario/mermas", json={"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "2", "nota": "Se mojó"})
    assert producto(api, arroz)["bajo_minimo"] is True
    assert [p["nombre"] for p in api.get("/api/inventario/productos", params={"solo_bajo_minimo": True}).json()] == ["Arroz"]


def test_nombres_de_producto_no_se_repiten(api):
    crear_producto(api, nombre="Arroz")
    respuesta = api.post("/api/inventario/productos", json={"uuid": nuevo(), "nombre": "arroz"})
    assert respuesta.status_code == 409


def test_vender_sin_producto_no_toca_el_inventario(api):
    arroz = crear_producto(api, stock="10")
    orden = nuevo()
    api.post("/api/ventas/", json={"uuid": orden, "tipo": "orden_activa"})
    api.post(f"/api/ventas/{orden}/items", json={"uuid": nuevo(), "nombre_producto": "Arroz", "monto": "5.00"})
    assert producto(api, arroz)["stock_actual"] == "10.000"


def test_producto_inexistente_avisa_y_la_venta_sigue(api):
    _, respuesta = vender(api, nuevo(), "1")
    assert respuesta.status_code == 201
    assert "no está en el inventario" in respuesta.json()["avisos"][0]


def test_si_inventario_falla_la_venta_se_guarda_igual(api, monkeypatch):
    # "El fallo de un módulo no derriba a otro", dentro de una transacción
    def roto(_sesion, _datos):
        raise RuntimeError("disco lleno")

    monkeypatch.setitem(eventos._suscriptores["venta.item_registrado"], "inventario.descontar", roto)
    arroz = crear_producto(api, stock="10")
    orden, respuesta = vender(api, arroz, "1", monto="4.00")
    assert respuesta.status_code == 201
    assert api.get(f"/api/ventas/{orden}").json()["monto_total"] == "4.00"
    assert producto(api, arroz)["stock_actual"] == "10.000"
    assert "inventario.descontar" in api.get("/api/salud").json()["eventos_con_fallas"]
    eventos.fallos.clear()


def test_la_conciliacion_esta_vacia(api):
    arroz = crear_producto(api, stock="10")
    for _ in range(3):
        vender(api, arroz, "1.25")
    assert api.get("/api/inventario/conciliacion").json() == []


def _producto_con_stock(stock: str) -> str:
    from database import sesion_escritura_para
    from modules.inventario.schemas import ProductoEntrada
    from modules.inventario.servicio import crear_producto

    with sesion_escritura_para("anita") as sesion:
        producto, _ = crear_producto(
            sesion, ProductoEntrada(uuid=nuevo(), nombre="Arroz", unidad="kg", stock_inicial=Decimal(stock))
        )
        return producto.uuid


def test_ventas_simultaneas_no_pierden_descuentos():
    """Condición de carrera (auditor #1): muchos hilos venden el mismo producto
    a la vez, cada uno con su propia sesión y transacción, como FastAPI con
    varias peticiones en paralelo. El stock final debe ser exacto."""
    import modules.inventario.router  # noqa: F401 — registra la suscripción
    from database import sesion_escritura_para
    from modules.inventario.models import Producto
    from modules.inventario.servicio import conciliar
    from modules.ventas import servicio
    from modules.ventas.schemas import ItemEntrada, VentaEntrada

    arroz = _producto_con_stock("100")

    def vender_uno(_):
        with sesion_escritura_para("anita") as sesion:
            orden, _ = servicio.crear_venta(sesion, VentaEntrada(uuid=nuevo(), tipo="orden_activa"))
            servicio.agregar_item(
                sesion, orden.uuid,
                ItemEntrada(uuid=nuevo(), nombre_producto="Arroz", monto=Decimal("1"),
                            producto_uuid=arroz, cantidad_num=Decimal("0.5")),
            )

    with ThreadPoolExecutor(max_workers=8) as hilos:
        list(hilos.map(vender_uno, range(40)))

    with sesion_escritura_para("anita") as sesion:
        final = sesion.query(Producto).filter_by(uuid=arroz).one()
        assert final.stock_actual == Decimal("80.000")  # 100 − 40 × 0.5
        assert conciliar(sesion) == []


def test_items_simultaneos_en_la_misma_orden_suman_bien():
    """El total de una orden se recalcula leyendo sus items y escribiendo la
    suma: sin BEGIN IMMEDIATE, dos meseros agregando a la vez se pisarían."""
    from database import sesion_escritura_para
    from modules.ventas import servicio
    from modules.ventas.schemas import ItemEntrada, VentaEntrada

    with sesion_escritura_para("anita") as sesion:
        orden, _ = servicio.crear_venta(sesion, VentaEntrada(uuid=nuevo(), tipo="orden_activa"))
        orden_uuid = orden.uuid

    def agregar_uno(_):
        with sesion_escritura_para("anita") as sesion:
            servicio.agregar_item(
                sesion, orden_uuid, ItemEntrada(uuid=nuevo(), nombre_producto="Menú", monto=Decimal("2.50"))
            )

    with ThreadPoolExecutor(max_workers=8) as hilos:
        list(hilos.map(agregar_uno, range(40)))

    with sesion_escritura_para("anita") as sesion:
        venta = servicio.buscar_venta(sesion, orden_uuid)
        assert len(venta.items) == 40
        assert venta.monto_total == Decimal("100.00")


# ---- D-22: vencimientos y búsqueda por código de barras ----


def test_avisa_lo_que_vence_pronto_o_ya_vencio_si_queda_stock(api):
    from datetime import timedelta

    from fechas import dia_peruano

    hoy = dia_peruano()
    pronto = crear_producto(api, "Leche", "unidad", "6", tiene_vencimiento=True)
    vencido = crear_producto(api, "Yogur", "unidad", "2", tiene_vencimiento=True)
    lejos = crear_producto(api, "Atún", "unidad", "5", tiene_vencimiento=True)
    sin_stock = crear_producto(api, "Queso", "unidad", "0", tiene_vencimiento=True)
    for uuid, dias in ((pronto, 3), (vencido, -1), (lejos, 60), (sin_stock, 1)):
        r = api.patch(f"/api/inventario/productos/{uuid}", json={"vence_el": str(hoy + timedelta(days=dias))})
        assert r.status_code == 200, r.text
    estados = {p["nombre"]: (p["vence_pronto"], p["vencido"]) for p in api.get("/api/inventario/productos").json()}
    assert estados == {
        "Leche": (True, False),
        "Yogur": (True, True),
        "Atún": (False, False),
        "Queso": (False, False),  # sin stock no hay nada que vender antes
    }
    por_vencer = [p["nombre"] for p in api.get("/api/inventario/productos?por_vencer=true").json()]
    assert por_vencer == ["Leche", "Yogur"]
    assert api.get("/api/dashboard/resumen").json()["productos_por_vencer"] == 2


def test_la_fecha_se_borra_solo_si_se_pide(api):
    uuid = crear_producto(api, "Leche", "unidad", "6", tiene_vencimiento=True)
    api.patch(f"/api/inventario/productos/{uuid}", json={"vence_el": "2099-01-01"})
    api.patch(f"/api/inventario/productos/{uuid}", json={"precio_venta": "4.20"})
    assert producto(api, uuid)["vence_el"] == "2099-01-01"
    api.patch(f"/api/inventario/productos/{uuid}", json={"vence_el": None})
    assert producto(api, uuid)["vence_el"] is None


def test_se_busca_por_nombre_o_por_codigo_de_barras(api):
    crear_producto(api, "Leche Gloria", "unidad", "6", codigo_barras="7751271001234")
    crear_producto(api, "Arroz", "kg", "5")
    assert [p["nombre"] for p in api.get("/api/inventario/productos?buscar=7751271001234").json()] == ["Leche Gloria"]
    assert [p["nombre"] for p in api.get("/api/inventario/productos?buscar=gloria").json()] == ["Leche Gloria"]


def test_foto_del_producto_se_guarda_y_valida(api):
    img = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    uuid = crear_producto(api, "Galleta Soda", "unidad", "12", foto=img)
    assert producto(api, uuid)["foto"] == img
    r_edit = api.patch(f"/api/inventario/productos/{uuid}", json={"foto": None})
    assert r_edit.status_code == 200
    assert producto(api, uuid)["foto"] is None

    bad = api.post(
        "/api/inventario/productos",
        json={"uuid": nuevo(), "nombre": "Mala", "foto": "javascript:alert(1)"},
    )
    assert bad.status_code == 422


def test_buscar_codigo_web_responde_sugerencia_y_tolera_sin_red(api, monkeypatch):
    import httpx

    from modules.inventario import catalogo_web

    class RespuestaFalsa:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    monkeypatch.setattr(
        catalogo_web.httpx,
        "get",
        lambda *args, **kwargs: RespuestaFalsa(
            200,
            {
                "status": 1,
                "product": {
                    "product_name_es": "Leche Evaporada",
                    "brands": "Gloria",
                    "quantity": "400 g",
                    "image_front_small_url": "https://images.openfoodfacts.org/leche.jpg",
                },
            },
        ),
    )
    ok = api.get("/api/inventario/codigo/7751271001234")
    assert ok.status_code == 200
    assert ok.json() == {
        "encontrado": True,
        "codigo": "7751271001234",
        "nombre": "Leche Evaporada Gloria 400 g",
        "unidad": "unidad",
        "foto": "https://images.openfoodfacts.org/leche.jpg",
        "fuente": "Open Food Facts",
    }

    def sin_red(*_a, **_k):
        raise httpx.ConnectError("sin red")

    monkeypatch.setattr(catalogo_web.httpx, "get", sin_red)
    off = api.get("/api/inventario/codigo/7751271001234")
    assert off.status_code == 200
    assert off.json()["encontrado"] is False


def test_lotes_con_caducidad_distinta_y_salida_fefo(api):
    from datetime import timedelta

    from fechas import dia_peruano

    hoy = dia_peruano()
    vence_antes = (hoy + timedelta(days=3)).isoformat()
    vence_despues = (hoy + timedelta(days=20)).isoformat()

    puesto_1 = api.get("/api/inventario/ubicaciones").json()[0]
    puesto_2 = api.post(
        "/api/inventario/ubicaciones",
        json={"uuid": nuevo(), "nivel": "puesto", "nombre": "Puesto 2", "vende": True, "almacena": True},
    ).json()
    estante_2 = api.post(
        "/api/inventario/ubicaciones",
        json={
            "uuid": nuevo(),
            "nivel": "estante",
            "nombre": "Estante B",
            "padre_uuid": puesto_2["uuid"],
        },
    ).json()

    yogurt = crear_producto(api, nombre="Yogurt Gloria", unidad="unidad", stock=None, tiene_vencimiento=True)
    # Lote 1 en Puesto 1 (vence antes) y Lote 2 en Puesto 1 (vence después)
    r1 = api.post(
        "/api/inventario/ingresos",
        json={
            "uuid": nuevo(),
            "producto_uuid": yogurt,
            "cantidad": "3",
            "causa": "stock_inicial",
            "ubicacion_uuid": puesto_1["uuid"],
            "vence_el": vence_antes,
        },
    )
    assert r1.status_code == 200
    r2 = api.post(
        "/api/inventario/ingresos",
        json={
            "uuid": nuevo(),
            "producto_uuid": yogurt,
            "cantidad": "4",
            "causa": "stock_inicial",
            "ubicacion_uuid": puesto_1["uuid"],
            "vence_el": vence_despues,
        },
    )
    assert r2.status_code == 200

    p = producto(api, yogurt)
    assert p["vence_el"] == vence_antes
    assert len(p["lotes"]) == 2

    # Traslado de 2 unidades de P1 a P2-E01: resta de P1 y suma en P2-E01 conservando caducidad
    tr = api.post(
        "/api/inventario/traslados",
        json={
            "uuid": nuevo(),
            "origen_uuid": puesto_1["uuid"],
            "destino_uuid": estante_2["uuid"],
            "items": [{"uuid": nuevo(), "producto_uuid": yogurt, "cantidad": "2"}],
        },
    )
    assert tr.status_code == 201

    # Venta de 1 unidad en P1 agota el resto del lote 1 en P1 (3 - 2 trasladadas - 1 vendida = 0)
    vender(api, yogurt, "1")
    lotes_actuales = producto(api, yogurt)["lotes"]
    assert any(
        lote["ubicacion_uuid"] == estante_2["uuid"] and lote["cantidad"] == "2.000"
        for lote in lotes_actuales
    )
    assert any(
        lote["ubicacion_uuid"] == puesto_1["uuid"]
        and lote["vence_el"] == vence_despues
        and lote["cantidad"] == "4.000"
        for lote in lotes_actuales
    )


def test_kardex_diario_cruza_fecha_hora_stand_usuario_y_dimension(api):
    prod_uuid = crear_producto(
        api,
        nombre="Atún Primor",
        unidad="unidad",
        stock="5",
        codigo_barras="7750111222333",
    )
    ubicacion = api.get("/api/inventario/ubicaciones").json()[0]
    vender(api, prod_uuid, "2")

    kardex = api.get("/api/inventario/kardex", params={"ubicacion_uuid": ubicacion["uuid"]})
    assert kardex.status_code == 200
    filas = kardex.json()
    assert len(filas) >= 2
    venta_fila = next(f for f in filas if f["motivo"] == "venta" and f["producto_uuid"] == prod_uuid)
    assert venta_fila["tipo"] == "salida"
    assert venta_fila["delta"] == "-2.000"
    assert venta_fila["producto_nombre"] == "Atún Primor"
    assert venta_fila["producto_codigo_barras"] == "7750111222333"
    assert venta_fila["ubicacion_corto"] == ubicacion["corto"]
    assert venta_fila["ubicacion_nombre"] == ubicacion["nombre"]
    assert venta_fila["usuario"] is not None
    assert len(venta_fila["hora"]) == 8  # HH:MM:SS


def test_recepcion_sin_cantidad_crea_pendiente_y_completa_con_regalo(api):
    leche = crear_producto(api, nombre="Leche Gloria", unidad="unidad", stock="2")
    ubicacion = api.get("/api/inventario/ubicaciones").json()[0]
    prov = api.post(
        "/api/compras/proveedores",
        json={"uuid": nuevo(), "nombre": "Gloria Distribuidora"},
    ).json()
    orden = api.post(
        "/api/compras/ordenes",
        json={
            "uuid": nuevo(),
            "proveedor_uuid": prov["uuid"],
            "items": [
                {
                    "uuid": nuevo(),
                    "nombre_producto": "Leche Gloria",
                    "cantidad": "10 unidades",
                    "monto": "40.00",
                }
            ],
        },
    ).json()["orden"]

    rec = api.post(
        f"/api/compras/ordenes/{orden['uuid']}/recepcion",
        json={"items": [{"item_uuid": orden["items"][0]["uuid"], "estado": "recibido"}]},
    )
    assert rec.status_code == 200

    resumen = api.get("/api/dashboard/resumen").json()
    assert resumen["pendientes_inventariar"] == 1

    pendientes = api.get("/api/inventario/pendientes").json()
    assert len(pendientes) == 1
    assert pendientes[0]["nombre_producto"] == "Leche Gloria"
    assert pendientes[0]["cantidad_sugerida"] == "10"

    comp = api.post(
        f"/api/inventario/pendientes/{pendientes[0]['uuid']}/completar",
        json={
            "cantidad": "10",
            "cantidad_regalo": "2",
            "ubicacion_uuid": ubicacion["uuid"],
        },
    )
    assert comp.status_code == 200
    assert comp.json()["stock_actual"] == "14.000"
    assert comp.json()["costo_ultimo"] == "4.00"  # 40.00 ÷ 10 pagadas, el regalo no diluye costo
    assert api.get("/api/inventario/pendientes").json() == []
    assert api.get("/api/dashboard/resumen").json()["pendientes_inventariar"] == 0

    movs = api.get(f"/api/inventario/productos/{leche}/movimientos").json()
    assert any(m["motivo"] == "compra" and m["delta"] == "10.000" for m in movs)
    assert any(
        m["motivo"] == "ingreso" and m["causa"] == "bonificacion" and m["delta"] == "2.000"
        for m in movs
    )


def test_sugerencias_negativos_cruza_pendiente_y_pedido_cercano(api):
    from fechas import dia_peruano

    arroz = crear_producto(api, nombre="Arroz Extra", unidad="kg", stock="0")
    vender(api, arroz, "3")
    prov = api.post(
        "/api/compras/proveedores",
        json={"uuid": nuevo(), "nombre": "Molino Sur"},
    ).json()
    orden = api.post(
        "/api/compras/ordenes",
        json={
            "uuid": nuevo(),
            "proveedor_uuid": prov["uuid"],
            "fecha_estimada_llegada": dia_peruano().isoformat(),
            "items": [
                {
                    "uuid": nuevo(),
                    "nombre_producto": "Arroz Extra",
                    "cantidad": "25 kg",
                    "monto": "80.00",
                }
            ],
        },
    ).json()["orden"]

    sug_orden = api.get("/api/inventario/sugerencias-negativos").json()
    assert len(sug_orden) == 1
    assert sug_orden[0]["producto_uuid"] == arroz
    assert sug_orden[0]["estado_pedido"] == "pendiente"
    assert sug_orden[0]["pendiente_uuid"] is None

    rec = api.post(
        f"/api/compras/ordenes/{orden['uuid']}/recepcion",
        json={"items": [{"item_uuid": orden["items"][0]["uuid"], "estado": "recibido"}]},
    )
    assert rec.status_code == 200

    sug_pend = api.get("/api/inventario/sugerencias-negativos").json()
    assert len(sug_pend) == 1
    assert sug_pend[0]["estado_pedido"] == "pendiente_inventariar"
    assert sug_pend[0]["pendiente_uuid"] is not None


def test_codigo_interno_200_no_consulta_open_food_facts(api, monkeypatch):
    import httpx

    from modules.inventario import catalogo_web

    def fallo(*_a, **_k):
        raise AssertionError("No debe consultar Open Food Facts para códigos internos")

    monkeypatch.setattr(catalogo_web.httpx, "get", fallo)
    assert isinstance(httpx.get, object)
    r = api.get("/api/inventario/codigo/2000000000015")
    assert r.status_code == 200
    assert r.json() == {
        "encontrado": False,
        "codigo": "2000000000015",
        "nombre": None,
        "unidad": "unidad",
        "foto": None,
        "fuente": None,
    }


def test_buscar_codigo_web_consulta_catalogos_secundarios_y_upcitemdb(api, monkeypatch):
    from modules.inventario import catalogo_web

    class RespuestaFalsa:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    def mock_open_beauty(url, **_k):
        if "openbeautyfacts.org" in url:
            return RespuestaFalsa(
                200,
                {
                    "status": 1,
                    "product": {
                        "product_name": "Crema hidratante",
                        "brands": "Nivea",
                        "quantity": "200 ml",
                        "image_front_small_url": "https://images.openbeautyfacts.org/crema.jpg",
                    },
                },
            )
        return RespuestaFalsa(200, {"status": 0})

    monkeypatch.setattr(catalogo_web.httpx, "get", mock_open_beauty)
    belleza = api.get("/api/inventario/codigo/4005808890590")
    assert belleza.status_code == 200
    assert belleza.json()["encontrado"] is True
    assert belleza.json()["fuente"] == "Open Beauty Facts"
    assert belleza.json()["nombre"] == "Crema hidratante Nivea 200 ml"

    def mock_upcitemdb(url, **_k):
        if "upcitemdb.com" in url:
            return RespuestaFalsa(
                200,
                {
                    "code": "OK",
                    "items": [
                        {
                            "title": "Pulse Oximeter",
                            "brand": "CONTEC",
                            "images": ["https://img.example.com/oxi.jpg"],
                        }
                    ],
                },
            )
        return RespuestaFalsa(200, {"status": 0})

    monkeypatch.setattr(catalogo_web.httpx, "get", mock_upcitemdb)
    upc = api.get("/api/inventario/codigo/6945040100188")
    assert upc.status_code == 200
    assert upc.json()["encontrado"] is True
    assert upc.json()["fuente"] == "UPCitemdb"
    assert upc.json()["nombre"] == "Pulse Oximeter CONTEC"
    assert upc.json()["foto"] == "https://img.example.com/oxi.jpg"


def test_buscar_codigo_web_rechaza_codigo_de_stand(api, monkeypatch):
    from modules.inventario import catalogo_web

    def fallo(*_a, **_k):
        raise AssertionError("No debe consultar internet para códigos de stand")

    monkeypatch.setattr(catalogo_web.httpx, "get", fallo)
    for stand_code in ("MP-UB-0001", "P1-E01", "p2"):
        r = api.get(f"/api/inventario/codigo/{stand_code}")
        assert r.status_code == 200
        assert r.json()["encontrado"] is False


def test_no_permite_guardar_codigo_de_stand_como_codigo_de_producto(api):
    for codigo_stand in ("MP-UB-0001", "P1", "P1-E02"):
        malo = api.post(
            "/api/inventario/productos",
            json={"uuid": nuevo(), "nombre": f"Mal {codigo_stand}", "codigo_barras": codigo_stand},
        )
        assert malo.status_code == 422

    prod_uuid = nuevo()
    ok = api.post(
        "/api/inventario/productos",
        json={"uuid": prod_uuid, "nombre": "Galleta Soda"},
    )
    assert ok.status_code == 201
    edit_malo = api.patch(
        f"/api/inventario/productos/{prod_uuid}",
        json={"codigo_barras": "MP-UB-0003"},
    )
    assert edit_malo.status_code == 422
