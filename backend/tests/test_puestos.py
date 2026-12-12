"""Inventario por puestos y estantes (ADR-060), traslados (D-57), ingresos
(D-63), salidas sin venta con causa (D-64), venta con puesto (D-58), roles
(ADR-059) y avisos (D-66)."""

from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from main import app
from seguridad import crear_token


def nuevo() -> str:
    return str(uuid4())


def cabeceras(usuario: str, rol: str) -> dict:
    return {"Authorization": f"Bearer {crear_token('demo', usuario, rol)}"}


@pytest.fixture()
def http():
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture()
def dueno(http):
    http.headers.update(cabeceras("demo", "dueno"))
    return http


GESTOR = cabeceras("demo-gestor", "gestor")
VENDE = cabeceras("demo-vende", "vendedor")


def crear_producto(api, nombre="Arroz", stock="10", **extra) -> str:
    uuid = nuevo()
    r = api.post("/api/inventario/productos",
                 json={"uuid": uuid, "nombre": nombre, "unidad": "kg", "stock_inicial": stock, **extra})
    assert r.status_code == 201, r.text
    return uuid


def puestos(api) -> list[dict]:
    return [u for u in api.get("/api/inventario/ubicaciones").json() if u["nivel"] == "puesto"]


def abrir_puesto(api, nombre="Puesto 2", vende=False, almacena=True) -> dict:
    r = api.post("/api/inventario/ubicaciones",
                 json={"uuid": nuevo(), "nivel": "puesto", "nombre": nombre, "vende": vende, "almacena": almacena})
    assert r.status_code == 201, r.text
    return r.json()


def producto(api, uuid) -> dict:
    return next(p for p in api.get("/api/inventario/productos").json() if p["uuid"] == uuid)


def stock_en(api, producto_uuid, puesto_uuid) -> Decimal:
    for s in producto(api, producto_uuid)["stock_por_puesto"]:
        if s["puesto_uuid"] == puesto_uuid:
            return Decimal(s["stock"])
    return Decimal("0")


def vender(api, producto_uuid, cantidad, puesto_uuid=None) -> dict:
    venta = nuevo()
    r = api.post("/api/ventas/", json={"uuid": venta, "tipo": "orden_activa", "puesto_uuid": puesto_uuid})
    assert r.status_code in (200, 201), r.text
    r = api.post(f"/api/ventas/{venta}/items", json={
        "uuid": nuevo(), "nombre_producto": "x", "monto": "1.00",
        "producto_uuid": producto_uuid, "cantidad_num": cantidad,
    })
    assert r.status_code in (200, 201), r.text
    return r.json()


# ---------------------------------------------------------------- puestos

def test_siempre_hay_un_puesto_principal_que_vende(dueno):
    [p1] = puestos(dueno)
    assert (p1["corto"], p1["vende"], p1["almacena"], p1["codigo"].startswith("MP-UB-")) == ("P1", True, True, True)


def test_el_stock_inicial_queda_en_el_puesto_principal(dueno):
    arroz = crear_producto(dueno, stock="10")
    [p1] = puestos(dueno)
    assert stock_en(dueno, arroz, p1["uuid"]) == Decimal("10")


def test_estante_tiene_codigo_para_qr_y_cuenta_en_su_puesto(dueno):
    [p1] = puestos(dueno)
    r = dueno.post("/api/inventario/ubicaciones",
                   json={"uuid": nuevo(), "nivel": "estante", "nombre": "Menestras", "padre_uuid": p1["uuid"]})
    assert r.status_code == 201, r.text
    estante = r.json()
    assert estante["corto"] == "P1-E01" and estante["puesto_uuid"] == p1["uuid"]
    assert dueno.get(f"/api/inventario/ubicaciones/codigo/{estante['codigo'].lower()}").json()["uuid"] == estante["uuid"]

    lentejas = crear_producto(dueno, "Lentejas", stock="0")
    dueno.post("/api/inventario/ingresos", json={
        "uuid": nuevo(), "producto_uuid": lentejas, "cantidad": "3", "causa": "stock_inicial",
        "ubicacion_uuid": estante["uuid"],
    })
    assert stock_en(dueno, lentejas, p1["uuid"]) == Decimal("3")


def test_crear_un_puesto_es_solo_del_dueno(http):
    r = http.post("/api/inventario/ubicaciones", headers=GESTOR,
                  json={"uuid": nuevo(), "nivel": "puesto", "nombre": "Puesto 2", "almacena": True})
    assert r.status_code == 403


def test_tiene_que_quedar_un_puesto_que_venda(dueno):
    [p1] = puestos(dueno)
    r = dueno.patch(f"/api/inventario/ubicaciones/{p1['uuid']}", json={"vende": False})
    assert r.status_code == 409


def test_no_se_desactiva_un_puesto_con_mercaderia(dueno):
    p2 = abrir_puesto(dueno, vende=True)
    arroz = crear_producto(dueno, stock="2", ubicacion_uuid=p2["uuid"])
    assert dueno.patch(f"/api/inventario/ubicaciones/{p2['uuid']}", json={"activa": False}).status_code == 409
    dueno.post("/api/inventario/ajustes", json={"uuid": nuevo(), "producto_uuid": arroz, "contado": "0",
                                               "ubicacion_uuid": p2["uuid"]})
    assert dueno.patch(f"/api/inventario/ubicaciones/{p2['uuid']}", json={"activa": False}).status_code == 200


# ---------------------------------------------------------------- traslados

def test_un_traslado_mueve_sin_cambiar_el_total(dueno):
    [p1] = puestos(dueno)
    p2 = abrir_puesto(dueno)
    arroz = crear_producto(dueno, stock="10")
    traslado = {"uuid": nuevo(), "origen_uuid": p1["uuid"], "destino_uuid": p2["uuid"],
                "items": [{"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "4"}]}
    r = dueno.post("/api/inventario/traslados", json=traslado)
    assert r.status_code == 201, r.text
    assert dueno.post("/api/inventario/traslados", json=traslado).status_code == 200  # reenvío: no duplica

    assert stock_en(dueno, arroz, p1["uuid"]) == Decimal("6")
    assert stock_en(dueno, arroz, p2["uuid"]) == Decimal("4")
    assert Decimal(producto(dueno, arroz)["stock_actual"]) == Decimal("10")
    assert dueno.get("/api/inventario/conciliacion").json() == []
    assert len(dueno.get("/api/inventario/traslados").json()) == 1


def test_traslado_al_mismo_lugar_se_rechaza(dueno):
    [p1] = puestos(dueno)
    arroz = crear_producto(dueno)
    r = dueno.post("/api/inventario/traslados", json={
        "uuid": nuevo(), "origen_uuid": p1["uuid"], "destino_uuid": p1["uuid"],
        "items": [{"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1"}]})
    assert r.status_code == 422


def test_quien_vende_no_registra_traslados_pero_ve_el_aviso(dueno, http):
    [p1] = puestos(dueno)
    p2 = abrir_puesto(dueno)
    arroz = crear_producto(dueno, stock="10")
    cuerpo = {"uuid": nuevo(), "origen_uuid": p2["uuid"], "destino_uuid": p1["uuid"],
              "items": [{"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1"}]}
    assert http.post("/api/inventario/traslados", json=cuerpo, headers=VENDE).status_code == 403
    assert http.post("/api/inventario/traslados", json=cuerpo, headers=GESTOR).status_code == 201
    avisos = http.get("/api/avisos", headers=VENDE).json()
    assert any(a["tipo"] == "traslado" and "Puesto 2" in a["mensaje"] for a in avisos)


# ---------------------------------------------------------------- ingresos y salidas

def test_ingreso_y_salida_con_causa_quedan_en_el_historial(dueno):
    arroz = crear_producto(dueno, stock="5")
    assert dueno.post("/api/inventario/ingresos", json={
        "uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1", "causa": "bonificacion"}).status_code == 200
    assert dueno.post("/api/inventario/mermas", json={
        "uuid": nuevo(), "producto_uuid": arroz, "cantidad": "2", "causa": "consumo_casa"}).status_code == 200
    assert Decimal(producto(dueno, arroz)["stock_actual"]) == Decimal("4")
    historial = dueno.get(f"/api/inventario/productos/{arroz}/movimientos").json()
    assert [(m["motivo"], m["causa"], m["registrado_por"]) for m in historial[:2]] == [
        ("merma", "consumo_casa", "demo"), ("ingreso", "bonificacion", "demo")]


def test_una_perdida_solo_la_ve_el_dueno(dueno, http):
    arroz = crear_producto(dueno, stock="5")
    r = http.post("/api/inventario/mermas", headers=GESTOR, json={
        "uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1", "causa": "perdida", "nota": "faltó en el conteo"})
    assert r.status_code == 200
    assert [a["tipo"] for a in dueno.get("/api/avisos").json()] == ["perdida"]
    assert http.get("/api/avisos", headers=GESTOR).json() == []
    assert http.get("/api/avisos", headers=VENDE).json() == []


def test_merma_sin_causa_sigue_funcionando(dueno):
    # Las colas offline de antes de las causas mandan la merma sin "causa"
    arroz = crear_producto(dueno, stock="5")
    r = dueno.post("/api/inventario/mermas", json={"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1"})
    assert r.status_code == 200


def test_el_conteo_es_por_puesto(dueno):
    [p1] = puestos(dueno)
    p2 = abrir_puesto(dueno)
    arroz = crear_producto(dueno, stock="10")
    dueno.post("/api/inventario/ingresos", json={
        "uuid": nuevo(), "producto_uuid": arroz, "cantidad": "20", "causa": "stock_inicial", "ubicacion_uuid": p2["uuid"]})
    r = dueno.post("/api/inventario/ajustes", json={
        "uuid": nuevo(), "producto_uuid": arroz, "contado": "8", "ubicacion_uuid": p1["uuid"]})
    assert Decimal(r.json()["diferencia"]) == Decimal("-2")
    assert stock_en(dueno, arroz, p2["uuid"]) == Decimal("20")
    assert Decimal(producto(dueno, arroz)["stock_actual"]) == Decimal("28")


# ---------------------------------------------------------------- compras y ventas

def test_la_venta_descuenta_del_puesto_donde_se_vendio(dueno):
    [p1] = puestos(dueno)
    p2 = abrir_puesto(dueno, vende=True)
    arroz = crear_producto(dueno, stock="10")
    venta = vender(dueno, arroz, "3", puesto_uuid=p2["uuid"])
    assert venta["venta"]["puesto_uuid"] == p2["uuid"]
    assert stock_en(dueno, arroz, p2["uuid"]) == Decimal("-3")
    assert stock_en(dueno, arroz, p1["uuid"]) == Decimal("10")
    # Nunca se bloquea: se guarda y se dice de dónde traer
    assert any("Puesto 1" in aviso and "trasladar" in aviso for aviso in venta["avisos"])


def test_si_falta_en_el_puesto_le_avisa_al_gestor(dueno, http):
    p2 = abrir_puesto(dueno, vende=True)
    arroz = crear_producto(dueno, stock="10")
    vender(dueno, arroz, "1", puesto_uuid=p2["uuid"])
    avisos = http.get("/api/avisos", headers=GESTOR).json()
    assert [a["tipo"] for a in avisos] == ["traer_de_otro_puesto"]
    assert http.get("/api/avisos", headers=VENDE).json() == []


def test_la_venta_sin_puesto_usa_el_principal(dueno):
    [p1] = puestos(dueno)
    arroz = crear_producto(dueno, stock="10")
    vender(dueno, arroz, "2")
    assert stock_en(dueno, arroz, p1["uuid"]) == Decimal("8")


def test_anular_un_item_lo_devuelve_al_puesto_de_donde_salio(dueno):
    p2 = abrir_puesto(dueno, vende=True)
    arroz = crear_producto(dueno, stock="5", ubicacion_uuid=p2["uuid"])
    resultado = vender(dueno, arroz, "2", puesto_uuid=p2["uuid"])
    venta, item = resultado["venta"]["uuid"], resultado["venta"]["items"][0]["uuid"]
    assert dueno.delete(f"/api/ventas/{venta}/items/{item}").status_code == 200
    assert stock_en(dueno, arroz, p2["uuid"]) == Decimal("5")


def test_la_compra_entra_al_puesto_elegido(dueno):
    p2 = abrir_puesto(dueno)
    arroz = crear_producto(dueno, stock="0")
    proveedor = dueno.post("/api/compras/proveedores", json={"uuid": nuevo(), "nombre": "Norte"}).json()
    orden = dueno.post("/api/compras/ordenes", json={
        "uuid": nuevo(), "proveedor_uuid": proveedor["uuid"],
        "items": [{"uuid": nuevo(), "nombre_producto": "Arroz", "monto": "50.00"}]}).json()["orden"]
    r = dueno.post(f"/api/compras/ordenes/{orden['uuid']}/recepcion", json={
        "destino_uuid": p2["uuid"],
        "items": [{"item_uuid": orden["items"][0]["uuid"], "estado": "recibido", "cantidad_stock": "25"}]})
    assert r.status_code == 200, r.text
    assert stock_en(dueno, arroz, p2["uuid"]) == Decimal("25")


# ---------------------------------------------------------------- roles y avisos

def test_quien_vende_consulta_el_inventario_pero_no_lo_cambia(dueno, http):
    arroz = crear_producto(dueno)
    assert http.get("/api/inventario/productos", headers=VENDE).status_code == 200
    for ruta, cuerpo in (
        ("/api/inventario/productos", {"uuid": nuevo(), "nombre": "Azúcar"}),
        ("/api/inventario/ajustes", {"uuid": nuevo(), "producto_uuid": arroz, "contado": "1"}),
        ("/api/inventario/mermas", {"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1"}),
        ("/api/inventario/ingresos", {"uuid": nuevo(), "producto_uuid": arroz, "cantidad": "1", "causa": "otro"}),
    ):
        r = http.post(ruta, json=cuerpo, headers=VENDE)
        assert r.status_code == 403 and "Gestiona" in r.json()["detail"], ruta


def test_avisar_al_dueno_y_marcar_leido(dueno, http):
    cuerpo = {"uuid": nuevo(), "mensaje": "Se acabó el azúcar"}
    assert http.post("/api/avisos/al-dueno", json=cuerpo, headers=VENDE).status_code == 201
    assert http.post("/api/avisos/al-dueno", json=cuerpo, headers=VENDE).status_code == 200  # reenvío
    assert http.get("/api/avisos", headers=GESTOR).json() == []
    [aviso] = dueno.get("/api/avisos").json()
    assert (aviso["autor"], aviso["leido"]) == ("demo-vende", False)
    assert dueno.get("/api/avisos/pendientes").json() == {"sin_leer": 1}
    assert dueno.post(f"/api/avisos/{aviso['uuid']}/leido").status_code == 204
    assert dueno.get("/api/avisos/pendientes").json() == {"sin_leer": 0}


def test_cada_rol_ve_solo_lo_suyo(http):
    for ruta in ("/api/analisis?periodo=semana", "/api/respaldo/copia"):
        assert http.get(ruta, headers=GESTOR).status_code == 403, ruta
    assert http.get("/api/compras/ordenes", headers=VENDE).status_code == 403
    assert http.get("/api/compras/ordenes", headers=GESTOR).status_code == 200
    # Lo del día a día lo hace cualquiera
    assert http.get("/api/caja", headers=VENDE).status_code == 200
    assert http.get("/api/gastos", headers=VENDE).status_code == 200
    assert http.post("/api/dashboard/demo/reiniciar", headers=VENDE).status_code == 403


def test_el_asistente_no_ofrece_pantallas_de_otro_rol():
    from ia.acciones import PANTALLAS, ROL_DE_PANTALLA, solo_las_del_rol

    assert set(ROL_DE_PANTALLA) == set(PANTALLAS)
    acciones = [{"tipo": "ir_a", "pantalla": p, "etiqueta": e} for p, e in PANTALLAS.items()]
    assert {a["pantalla"] for a in solo_las_del_rol(acciones, "vendedor")} == {"caja", "ventas", "fiados", "gastos"}
    assert "analisis" not in {a["pantalla"] for a in solo_las_del_rol(acciones, "gestor")}
    assert len(solo_las_del_rol(acciones, "dueno")) == len(PANTALLAS)


def test_en_la_practica_las_cuentas_no_se_cambian(dueno):
    """El PIN 0000 de la demo es público: nadie le cambia el PIN a demo ni crea cuentas."""
    assert [u["nombre_usuario"] for u in dueno.get("/api/auth/usuarios").json()] == [
        "demo", "demo-gestor", "demo-vende",
    ]
    r = dueno.post("/api/auth/usuarios", json={"nombre_usuario": "intruso", "rol": "dueno", "pin": "1234"})
    assert r.status_code == 403 and "demo-gestor" in r.json()["detail"]
    assert dueno.patch("/api/auth/usuarios/demo", json={"pin": "9999"}).status_code == 403
    assert dueno.delete("/api/auth/usuarios/demo-vende").status_code == 403


def test_usuarios_del_negocio(http):
    dueno = TestClient(app, headers={"Authorization": f"Bearer {crear_token('anita', 'anita', 'dueno')}"})
    r = dueno.post("/api/auth/usuarios", json={"nombre_usuario": "Rosa", "rol": "vendedor", "pin": "4321"})
    assert r.status_code == 201 and r.json() == {"nombre_usuario": "rosa", "rol": "vendedor"}
    ingreso = http.post("/api/auth/ingresar", json={"nombre_usuario": "rosa", "pin": "4321"}).json()
    assert (ingreso["usuario"], ingreso["rol"]) == ("rosa", "vendedor")
    rosa = {"Authorization": f"Bearer {ingreso['token']}"}
    assert http.get("/api/auth/usuarios", headers=rosa).status_code == 403
    assert http.get("/api/auth/yo", headers=rosa).json() == {"usuario": "rosa", "rol": "vendedor"}

    # El cambio de rol vale desde la siguiente petición, sin volver a ingresar
    assert dueno.patch("/api/auth/usuarios/rosa", json={"rol": "gestor"}).json()["rol"] == "gestor"
    assert http.get("/api/auth/yo", headers=rosa).json()["rol"] == "gestor"
    # Cambiar el PIN cierra las sesiones abiertas con el PIN anterior (D-68); el nuevo entra
    assert dueno.patch("/api/auth/usuarios/rosa", json={"pin": "8642"}).status_code == 200
    assert http.get("/api/auth/yo", headers=rosa).status_code == 401
    nuevo = http.post("/api/auth/ingresar", json={"nombre_usuario": "rosa", "pin": "8642"}).json()["token"]
    rosa = {"Authorization": f"Bearer {nuevo}"}
    assert http.get("/api/auth/yo", headers=rosa).json() == {"usuario": "rosa", "rol": "gestor"}
    # Cambiar el PIN de otra persona no cierra la sesión del dueño
    assert dueno.get("/api/auth/yo").status_code == 200
    assert dueno.delete("/api/auth/usuarios/rosa").status_code == 204
    assert http.get("/api/auth/yo", headers=rosa).status_code == 401
    # Nadie se quita a sí mismo ni deja al negocio sin dueño
    assert dueno.delete("/api/auth/usuarios/anita").status_code == 409
    assert dueno.patch("/api/auth/usuarios/anita", json={"rol": "vendedor"}).status_code == 409


def test_un_token_de_antes_de_los_roles_pide_volver_a_ingresar(http):
    r = http.get("/api/auth/yo", headers={"Authorization": "Bearer demo:9999999999:abc"})
    assert r.status_code == 401 and "formato" in r.json()["detail"]


def test_no_hay_dos_puestos_con_el_mismo_nombre(dueno):
    abrir_puesto(dueno, "Puesto 2")
    r = dueno.post("/api/inventario/ubicaciones",
                   json={"uuid": nuevo(), "nivel": "puesto", "nombre": "puesto 2", "almacena": True})
    assert r.status_code == 409


def test_quien_vende_no_ve_el_costo(dueno, http):
    uuid = crear_producto(dueno)
    from sqlalchemy import select

    from database import sesion_para
    from modules.inventario.models import Producto

    with sesion_para("demo") as sesion:
        sesion.scalar(select(Producto).where(Producto.uuid == uuid)).costo_ultimo = Decimal("3.20")
        sesion.commit()
    assert producto(dueno, uuid)["costo_ultimo"] == "3.20"
    vendido = next(p for p in http.get("/api/inventario/productos", headers=VENDE).json() if p["uuid"] == uuid)
    assert vendido["costo_ultimo"] is None


def test_reenviar_un_traslado_responde_200_y_no_repite_avisos(dueno):
    p2 = abrir_puesto(dueno)
    uuid = crear_producto(dueno, stock="10")
    principal = puestos(dueno)[0]["uuid"]
    cuerpo = {"uuid": nuevo(), "origen_uuid": principal, "destino_uuid": p2["uuid"],
              "items": [{"uuid": nuevo(), "producto_uuid": uuid, "cantidad": "4"}]}
    assert dueno.post("/api/inventario/traslados", json=cuerpo).status_code == 201
    assert dueno.post("/api/inventario/traslados", json=cuerpo).status_code == 200
    repetido = {**cuerpo, "uuid": nuevo(), "items": cuerpo["items"] * 2}
    assert dueno.post("/api/inventario/traslados", json=repetido).status_code == 422


def test_un_solo_aviso_de_falta_por_dia(dueno, http):
    p2 = abrir_puesto(dueno, vende=True)
    uuid = crear_producto(dueno, stock="5")
    for _ in range(3):
        vender(dueno, uuid, "1", p2["uuid"])
    avisos = [a for a in http.get("/api/avisos", headers=GESTOR).json() if a["tipo"] == "traer_de_otro_puesto"]
    assert len(avisos) == 1


def test_lo_anotado_en_un_puesto_desactivado_no_se_rechaza(dueno):
    p2 = abrir_puesto(dueno)
    r = dueno.patch(f"/api/inventario/ubicaciones/{p2['uuid']}", json={"activa": False})
    assert r.status_code == 200, r.text
    uuid = crear_producto(dueno, stock="2")
    r = dueno.post("/api/inventario/mermas",
                   json={"uuid": nuevo(), "producto_uuid": uuid, "cantidad": "1", "ubicacion_uuid": p2["uuid"]})
    assert r.status_code in (200, 201), r.text


def test_la_primera_lista_de_un_negocio_nuevo_ya_trae_el_puesto_1(http):
    """La lectura abre su transacción antes de crear el Puesto 1: no debe responder vacía."""
    for _ in range(3):
        # Varias veces seguidas: el error dependía de qué conexión del pool tocara
        from database import Base, motor_de

        with motor_de("anita").begin() as conexion:
            for tabla in reversed(Base.metadata.sorted_tables):
                conexion.execute(tabla.delete())
        anita = {"Authorization": f"Bearer {crear_token('anita')}"}
        lugares = http.get("/api/inventario/ubicaciones", headers=anita).json()
        assert [u["nombre"] for u in lugares] == ["Puesto 1"]
