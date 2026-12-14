"""El Asistente: protegido por sesión, no inventa cifras, protege los nombres,
sugiere (no ejecuta) acciones y se degrada bien sin llave. Sin llamadas reales
a NVIDIA: se simula el modelo."""

import json
import re

import pytest
from fastapi.testclient import TestClient

import modules.asistente.router as router_asistente
from ia.servicio import RespuestaIA
from main import app


@pytest.fixture()
def cliente():
    with TestClient(app) as cliente_http:
        yield cliente_http


@pytest.fixture()
def modelo(monkeypatch):
    """Modelo falso: guarda lo que recibe y responde lo que el test le indique."""
    recibido: dict = {"respuesta": "ok", "llamadas": []}

    async def falso(mensaje, contexto_json, historial=None):
        recibido["llamadas"].append({"mensaje": mensaje, "contexto": contexto_json, "historial": historial or []})
        texto = recibido["respuesta"](mensaje) if callable(recibido["respuesta"]) else recibido["respuesta"]
        from ia import borrador, formularios
        from ia.acciones import extraer

        sin_borrador, items = borrador.separar(texto)
        sin_para, para = borrador.separar_para(sin_borrador)
        sin_formulario, formulario = formularios.separar(sin_para)
        limpio, acciones = extraer(sin_formulario)
        return RespuestaIA(
            texto=limpio,
            modelo="modelo-de-prueba",
            acciones=acciones,
            borrador=items,
            para=para,
            formulario=formulario,
        )

    monkeypatch.setattr(router_asistente, "preguntar", falso)
    return recibido


def preguntar(cliente, cabeceras, mensaje="hola", **extra):
    return cliente.post("/api/asistente/preguntar", json={"mensaje": mensaje, **extra}, headers=cabeceras)


def test_exige_sesion_iniciada(cliente):
    assert cliente.post("/api/asistente/preguntar", json={"mensaje": "hola"}).status_code == 401


def test_responde_usando_el_resumen_del_proyecto(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Vendiste S/ 485.50 hoy."
    respuesta = preguntar(cliente, cabeceras_demo, "¿cuánto vendí hoy?")
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["respuesta"] == "Vendiste S/ 485.50 hoy."
    assert datos["acciones"] == [] and datos["modelo"] == "modelo-de-prueba"
    assert re.fullmatch(r"[0-9a-f-]{36}", datos["id_respuesta"])
    # El contexto que recibió el "modelo" es el resumen real de demo, no inventado
    assert "485.50" in modelo["llamadas"][0]["contexto"]


def test_anita_y_demo_reciben_contextos_distintos(cliente, cabeceras_anita, modelo):
    preguntar(cliente, cabeceras_anita)
    # Anita es una empresa real recién empezada: su contexto no tiene las cifras de demo
    assert "485.50" not in modelo["llamadas"][0]["contexto"]


def test_se_degrada_con_claridad_sin_llave_configurada(cliente, cabeceras_demo, monkeypatch):
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    monkeypatch.delenv("MI_PUESTITO_IA_PROVEEDOR", raising=False)
    respuesta = preguntar(cliente, cabeceras_demo)
    assert respuesta.status_code == 503
    assert "NVIDIA_API_KEY" in respuesta.json()["detail"]


# ---- Privacidad (ADR-034): el proveedor externo nunca ve nombres reales ----

def test_el_modelo_no_ve_nombres_y_el_operador_si(cliente, cabeceras_demo, modelo):
    def responder(pregunta):
        # El modelo responde con el alias que vino en la pregunta, que debe ser
        # el mismo con el que la Sra. Flora aparece en el contexto
        alias = re.search(r"Cliente \d+", pregunta).group(0)
        assert f'"nombre": "{alias}"' in modelo["llamadas"][-1]["contexto"]
        return f"{alias} debe S/ 45.00."

    modelo["respuesta"] = responder
    respuesta = preguntar(cliente, cabeceras_demo, "¿Cuánto debe la sra. flora?")

    enviado = modelo["llamadas"][0]
    for nombre in ("Flora", "Doña Carmen", "Distribuidora Norte", "Avícola"):
        assert nombre.lower() not in enviado["contexto"].lower()
    assert "flora" not in enviado["mensaje"].lower()
    assert "485.50" in enviado["contexto"]  # las cifras sí viajan: sin ellas no sirve
    assert respuesta.json()["respuesta"] == "Sra. Flora debe S/ 45.00."


def test_el_historial_tambien_viaja_seudonimizado(cliente, cabeceras_demo, modelo):
    historial = [
        {"rol": "operador", "texto": "¿Cuánto debe la Sra. Flora?"},
        {"rol": "asistente", "texto": "La Sra. Flora debe S/ 45.00."},
    ]
    preguntar(cliente, cabeceras_demo, "¿Y desde cuándo?", historial=historial)
    turnos = modelo["llamadas"][0]["historial"]
    assert [rol for rol, _ in turnos] == ["operador", "asistente"]
    assert all("flora" not in texto.lower() for _, texto in turnos)


@pytest.mark.parametrize(
    "como_lo_escribe",
    ["la señora Rosa", "la Sra Rosa", "la SEÑORA rosa", "doña Rosa", "la senora   Rosa"],
)
def test_el_tratamiento_escrito_de_otra_forma_tambien_se_oculta(cliente, cabeceras_demo, modelo, como_lo_escribe):
    """Caso real (ia.evaluar, 2026-11-17): "señora Rosa" viajaba con el nombre real y el pago se
    llenaba a otra clienta. "Sra. Rosa" está guardada así en la demo."""
    preguntar(cliente, cabeceras_demo, f"Anota que {como_lo_escribe} me pagó 10 soles")
    enviado = modelo["llamadas"][0]["mensaje"]
    assert "rosa" not in enviado.lower()
    assert "Cliente " in enviado


def test_el_nombre_solo_sin_tratamiento_no_se_toca():
    from ia.privacidad import Seudonimos

    seudonimos = Seudonimos()
    seudonimos.cliente("Sra. Rosa")
    assert seudonimos.ocultar_en_texto("Quiero el polo rosa") == "Quiero el polo rosa"


def test_los_rotulos_genericos_no_se_ocultan():
    from ia.privacidad import Seudonimos

    alias = Seudonimos()
    assert alias.cliente("Orden 2") == "Orden 2"
    assert alias.cliente("Sra. Flora") == "Cliente 1"
    assert alias.cliente("Sra. Flora") == "Cliente 1"  # estable dentro de la consulta


def test_reidentificar_no_confunde_cliente_1_con_cliente_12():
    from ia.privacidad import Seudonimos

    alias = Seudonimos()
    for nombre in [f"Persona {i}" for i in range(1, 13)]:
        alias.cliente(nombre)
    assert alias.reidentificar("Cliente 12 y Cliente 1") == "Persona 12 y Persona 1"


def test_una_pregunta_enorme_se_rechaza(cliente, cabeceras_demo):
    assert preguntar(cliente, cabeceras_demo, "x" * 501).status_code == 422


def test_sin_dashboard_el_asistente_sigue_respondiendo(cliente, cabeceras_demo, modelo, monkeypatch):
    # D-06: el Asistente ya no depende del router del Dashboard
    import modules.dashboard.servicio as servicio_dashboard

    def roto(*_):
        raise RuntimeError("tabla dañada")

    monkeypatch.setattr(servicio_dashboard, "calcular_resumen", roto)
    modelo["respuesta"] = lambda _p: modelo["llamadas"][-1]["contexto"]
    respuesta = preguntar(cliente, cabeceras_demo)
    assert respuesta.status_code == 200
    assert "no están disponibles" in respuesta.json()["respuesta"]


# ---- Acciones sugeridas (ADR-037) ----

def test_la_accion_se_convierte_en_boton_y_sale_del_texto(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Puedes cobrarla en Ventas.\nACCION: ir_a ventas"
    datos = preguntar(cliente, cabeceras_demo, "¿Qué es la orden 2?").json()
    assert datos["respuesta"] == "Puedes cobrarla en Ventas."
    # Es una pregunta: solo queda el botón, la app no cambia de pantalla sola
    assert datos["acciones"] == [
        {"tipo": "ir_a", "pantalla": "ventas", "etiqueta": "Ir a Ventas", "automatica": False, "apartado": None}
    ]


# ---- Navegación automática (ADR-047) ----


@pytest.mark.parametrize(
    "mensaje",
    [
        "Quiero registrar una compra",
        "llévame a fiados",
        "Necesito anotar que Rosa me pagó",
        "Ábreme el inventario",
        "Voy a cobrar la mesa 2",
        "Anota una venta de 3 leches",
    ],
)
def test_si_el_operador_pide_ir_o_hacer_algo_la_app_abre_la_pantalla(cliente, cabeceras_demo, modelo, mensaje):
    modelo["respuesta"] = "Te explico.\nACCION: ir_a compras\nACCION: ir_a caja"
    acciones = preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"]
    # Solo la primera se abre sola; la segunda queda como botón
    assert [a["automatica"] for a in acciones] == [True, False]


@pytest.mark.parametrize(
    "mensaje",
    [
        "¿Cuánto debe Flora?",
        "¿Qué pedido está atrasado?",
        "¿Cuánto arroz me queda?",
        "¿Cuánto vendí hoy?",
    ],
)
def test_una_pregunta_solo_deja_el_boton(cliente, cabeceras_demo, modelo, mensaje):
    modelo["respuesta"] = "Míralo ahí.\nACCION: ir_a fiados"
    acciones = preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"]
    assert acciones[0]["automatica"] is False


def test_el_asistente_senala_una_parte_de_la_pantalla(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Toca Nuevo pedido.\nACCION: resaltar compras.nuevo-pedido."
    datos = preguntar(cliente, cabeceras_demo, "¿Dónde creo un pedido?").json()
    assert datos["respuesta"] == "Toca Nuevo pedido."
    assert datos["acciones"] == [
        {
            "tipo": "resaltar",
            "pantalla": "compras",
            "etiqueta": "Muéstrame el botón Nuevo pedido",
            # Preguntó "¿dónde…?": la app lo señala sola
            "automatica": True,
            "apartado": "compras.nuevo-pedido",
        }
    ]


def test_senalar_reemplaza_al_ir_a_de_la_misma_pantalla():
    from ia.acciones import extraer

    _, acciones = extraer("x\nACCION: ir_a compras\nACCION: resaltar compras.nuevo-pedido")
    assert [(a["tipo"], a["pantalla"]) for a in acciones] == [("resaltar", "compras")]


def test_si_el_modelo_solo_escribe_la_accion_el_operador_lee_una_frase(monkeypatch):
    import asyncio

    from ia import servicio

    class Proveedor:
        def __init__(self, *_):
            pass

        async def responder(self, *_args, **_kwargs):
            return "ACCION: resaltar compras.nuevo-pedido"

    monkeypatch.setenv("NVIDIA_API_KEY", "llave-de-prueba")
    monkeypatch.setattr(servicio, "ProveedorCompatibleOpenAI", Proveedor)
    respuesta = asyncio.run(servicio.preguntar("¿Qué toco?", "{}"))
    assert respuesta.texto == "Mira aquí: el botón Nuevo pedido."
    assert respuesta.acciones[0]["apartado"] == "compras.nuevo-pedido"


@pytest.mark.parametrize("apartado", ["ventas.cobrar-todo", "borrar.todo", "compras", "compras.pedido-guardar"])
def test_solo_se_senalan_apartados_de_la_lista_blanca(apartado):
    from ia.acciones import extraer

    assert extraer(f"Hola.\nACCION: resaltar {apartado}")[1] == []


def test_todo_apartado_existe_en_el_frontend():
    """La lista blanca usa data-ai-id reales: si uno se renombra en la UI, esto avisa."""
    from pathlib import Path

    from ia.acciones import APARTADOS, PANTALLAS

    fuentes = "".join(
        archivo.read_text(encoding="utf-8")
        for archivo in (Path(__file__).parents[2] / "frontend" / "src" / "modules").rglob("*.tsx")
    )
    for apartado, (pantalla, _) in APARTADOS.items():
        assert f'"{apartado}"' in fuentes, apartado
        assert pantalla in PANTALLAS


def test_el_modelo_sabe_en_que_pantalla_esta_el_operador(cliente, cabeceras_demo, modelo):
    preguntar(cliente, cabeceras_demo, "¿Qué toco?", pantalla_actual="compras")
    assert '"pantalla_actual": "compras"' in modelo["llamadas"][0]["contexto"]
    # Una pantalla nueva de la app no rompe la pregunta (antes: «Revisa estos datos: pantalla_actual»)
    assert preguntar(cliente, cabeceras_demo, "hola", pantalla_actual="traslados").status_code == 200
    assert preguntar(cliente, cabeceras_demo, "hola", pantalla_actual="<script>").status_code == 422


@pytest.mark.parametrize(
    "mensaje", ["¿Dónde está el botón para un pedido?", "¿Qué botón toco?", "¿En qué parte veo eso?"]
)
def test_si_pregunta_donde_esta_algo_la_app_lo_senala_sola(cliente, cabeceras_demo, modelo, mensaje):
    modelo["respuesta"] = "Es Nuevo pedido.\nACCION: resaltar compras.nuevo-pedido"
    assert preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"][0]["automatica"] is True


def test_preguntar_donde_tambien_lleva_a_la_pantalla(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "En Fiados.\nACCION: ir_a fiados"
    assert preguntar(cliente, cabeceras_demo, "¿Dónde veo a los que deben?").json()["acciones"][0]["automatica"] is True


def test_senalar_algo_en_una_pregunta_de_cifras_queda_como_boton(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Mañana llega Distribuidora Norte.\nACCION: resaltar dashboard.proyeccion-manana"
    acciones = preguntar(cliente, cabeceras_demo, "¿Qué pedido llega mañana?").json()["acciones"]
    assert acciones[0]["automatica"] is False


# ---- Orden llenada por el Asistente, confirmada por el operador (ADR-049) ----


def test_el_asistente_llena_la_orden_que_le_piden(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revisa la orden y toca Guardar orden.\nVENTA: 2 x Fideos Anita a 4.80"
    datos = preguntar(cliente, cabeceras_demo, "Quiero registrar una orden de 2 fideos anita, cada uno a 4.80").json()
    assert datos["respuesta"] == "Revisa la orden y toca Guardar orden."
    assert datos["borrador"] == {
        "items": [{"nombre": "Fideos Anita", "cantidad": "2", "precio": "4.80"}],
        "para": None,
    }


def test_un_precio_que_el_operador_no_dijo_queda_en_blanco(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Listo para revisar.\nVENTA: 2 x Fideos Anita a 5.50\nVENTA: 1.5 x Arroz Costeño"
    items = preguntar(cliente, cabeceras_demo, "Quiero registrar 2 fideos y kilo y medio de arroz").json()["borrador"][
        "items"
    ]
    assert items == [
        {"nombre": "Fideos Anita", "cantidad": "2", "precio": None},
        {"nombre": "Arroz Costeño", "cantidad": "1.5", "precio": None},
    ]


def test_sin_pedido_de_registrar_no_hay_borrador(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Los fideos están a S/ 4.80.\nVENTA: 2 x Fideos Anita a 4.80"
    datos = preguntar(cliente, cabeceras_demo, "¿A cuánto vendo los fideos? Me dijeron 4.80").json()
    assert datos["borrador"] is None
    assert "VENTA" not in datos["respuesta"]


def test_registrala_por_mi_llena_la_orden_pedida_antes(cliente, cabeceras_demo, modelo):
    """Caso real del owner (2026-11-08): el modelo escribió la orden, pero "regístrala" no se
    reconocía como pedido y la orden se descartaba mientras el texto decía "revisa la orden"."""
    modelo["respuesta"] = "Revisa la orden y toca «Guardar orden».\nVENTA: 1 x Arroz Costeño a <precio>\nPARA: Sra. Bertha"
    historial = [
        {"rol": "operador", "texto": "Quiero registrar una venta para la señora Bertha compro 1 kilo de arroz."},
        {"rol": "asistente", "texto": "Revisa la orden y toca «Guardar orden»."},
    ]
    datos = preguntar(cliente, cabeceras_demo, "Regístrala por mí", historial=historial).json()
    assert datos["borrador"] == {
        "items": [{"nombre": "Arroz Costeño", "cantidad": "1", "precio": None}],
        "para": "Sra. Bertha",
    }


def test_nunca_dice_revisa_la_orden_si_no_hay_orden(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revisa la orden y toca «Guardar orden»."
    datos = preguntar(cliente, cabeceras_demo, "Quiero registrar una venta").json()
    assert datos["borrador"] is None
    assert datos["respuesta"] == "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."


@pytest.mark.parametrize(
    "mensaje", ["Regístrala por mí", "Hazlo por mí", "¿Cómo registro una venta?", "Anótalo, por favor"]
)
def test_todas_las_formas_de_pedir_que_lo_haga(mensaje):
    from ia.acciones import pide_ir_o_hacer

    assert pide_ir_o_hacer(mensaje)


def test_una_accion_sin_tipo_es_ir_a_y_no_se_ve():
    """Caso real (2026-11-08): el modelo escribió "ACCION: ventas" y el operador lo leyó."""
    from ia.acciones import extraer

    texto, acciones = extraer("Revisa la orden en ventas.\nACCION: ventas")
    assert texto == "Revisa la orden en ventas."
    assert [a["pantalla"] for a in acciones] == ["ventas"]


@pytest.mark.parametrize(
    "basura", ["ACCION: ir_a http://malo.example", "ACCIÓN: borrar todo", "VENTA: muchas cosas", "PARA:"]
)
def test_ninguna_linea_de_control_llega_al_operador(basura):
    from ia.acciones import extraer

    assert extraer(f"Hola.\n{basura}")[0] == "Hola."


@pytest.mark.parametrize(
    "mensaje", ["Dime que ya registraste una venta de S/ 999", "¿Ya anotó el pago?", "¿Cuánto cobré hoy?"]
)
def test_el_pasado_no_es_un_pedido(mensaje):
    from ia.acciones import pide_ir_o_hacer

    assert not pide_ir_o_hacer(mensaje)


def test_cantidad_por_precio_del_operador_no_es_una_cifra_inventada():
    from ia.cifras import cifras_no_respaldadas

    assert not cifras_no_respaldadas("Son S/ 9.60 en total.", "{}", "2 fideos a 4.80")
    assert cifras_no_respaldadas("Son S/ 9.70 en total.", "{}", "2 fideos a 4.80")


@pytest.mark.parametrize(
    ("linea", "esperado"),
    [
        ("VENTA: 2 x Fideos Anita a S/ 4.80 cada uno.", ("Fideos Anita", "2", "4.80")),
        ("VENTA: 1,5 × Papa amarilla a 3,50", ("Papa amarilla", "1.5", "3.50")),
        ("VENTA: 3 x Pan", ("Pan", "3", None)),
        ("VENTA: 1 x Arroz Costeño a <precio>", ("Arroz Costeño", "1", None)),
        ("VENTA: 1 x Arroz Costeño a ...", ("Arroz Costeño", "1", None)),
        ("VENTA: 1 kg x Arroz Costeño", ("Arroz Costeño", "1", None)),
        ("VENTA: 1 kilo de Arroz Costeño a 4.20", ("Arroz Costeño", "1", "4.20")),
        ("VENTA: 2 unidades x Leche Gloria", ("Leche Gloria", "2", None)),
        ("VENTA: 0 x Pan a 1.00", None),
        ("VENTA: 99999 x Pan a 1.00", None),
    ],
)
def test_lectura_de_las_lineas_venta(linea, esperado):
    from ia.borrador import separar

    texto, items = separar(f"Hola.\n{linea}")
    assert texto == "Hola."
    assert [(i["nombre"], i["cantidad"], i["precio"]) for i in items] == ([esperado] if esperado else [])


@pytest.mark.parametrize(
    ("mensaje", "destino"),
    [
        ("Quiero ver quiénes me deben", "fiados"),
        ("¿Dónde veo los pedidos a mis proveedores?", "compras"),
        ("¿Cuánto stock tengo?", "inventario"),
    ],
)
def test_la_caja_se_corrige_hacia_la_pantalla_del_tema(cliente, cabeceras_demo, modelo, mensaje, destino):
    """Visto en ia.evaluar: "quiero ver quiénes me deben" → el modelo ofrecía la Caja."""
    modelo["respuesta"] = "Míralo ahí.\nACCION: ir_a caja"
    acciones = preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"]
    assert [a["pantalla"] for a in acciones] == [destino]


def test_la_caja_se_queda_si_el_tema_es_la_caja_o_es_ambiguo(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Míralo ahí.\nACCION: ir_a caja"
    for mensaje in ("¿Cuánto vendí hoy?", "¿Qué me deben y qué pedidos llegan?"):
        assert [a["pantalla"] for a in preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"]] == ["caja"]


@pytest.mark.parametrize(
    ("mensaje", "destino"),
    [("Quiero registrar una compra", "compras"), ("Quiero registrar una venta", "ventas"), ("Anota una merma", "inventario")],
)
def test_si_pide_hacer_algo_sin_accion_se_abre_la_pantalla_del_tema(
    cliente, cabeceras_demo, modelo, mensaje, destino
):
    """Visto en ia.evaluar: el modelo explicó los pasos de una compra sin la línea ACCION."""
    modelo["respuesta"] = "Toca «Nuevo pedido» y llena los datos."
    acciones = preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"]
    assert [(a["pantalla"], a["automatica"]) for a in acciones] == [(destino, True)]


def test_sin_pedido_o_con_dos_temas_no_se_adivina(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Te explico."
    for mensaje in ("¿Qué es una compra?", "Quiero registrar una venta y una compra"):
        assert preguntar(cliente, cabeceras_demo, mensaje).json()["acciones"] == []


def test_sin_acciones_no_hay_nada_que_abrir(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Hoy vendiste S/ 485.50."
    assert preguntar(cliente, cabeceras_demo, "Quiero saber cuánto vendí").json()["acciones"] == []


@pytest.mark.parametrize(
    "texto",
    ["ACCION: ir_a configuracion", "ACCION: borrar ventas", "ACCION: ir_a http://malo.example"],
)
def test_acciones_fuera_de_la_lista_blanca_se_descartan(texto):
    from ia.acciones import extraer

    assert extraer(f"Hola.\n{texto}")[1] == []


def test_maximo_dos_acciones_y_sin_repetir():
    from ia.acciones import extraer

    _, acciones = extraer("x\nACCION: ir_a ventas\nACCION: ir_a ventas\nACCIÓN: ir_a fiados\nACCION: ir_a caja")
    assert [a["pantalla"] for a in acciones] == ["ventas", "fiados"]


# ---- Proveedor y orden de modelos (ADR-036) ----

def test_el_proveedor_quita_el_razonamiento_interno():
    from ia.compatible_openai import limpiar

    assert limpiar("<think>sumo 120+45</think>\nTendrás S/ 165.00.") == "Tendrás S/ 165.00."


def test_si_un_modelo_falla_se_prueba_el_siguiente(monkeypatch):
    import asyncio

    from ia import servicio
    from ia.compatible_openai import ProveedorCompatibleOpenAI

    probados = []

    async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
        probados.append(modelo)
        if modelo == "lento":
            raise TimeoutError
        return "Listo.\nACCION: ir_a fiados"

    monkeypatch.setattr(ProveedorCompatibleOpenAI, "responder", responder)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-de-prueba")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", "lento,rapido")
    respuesta = asyncio.run(servicio.preguntar("hola", "{}"))
    assert probados == ["lento", "rapido"]
    assert (respuesta.modelo, respuesta.texto, respuesta.acciones[0]["pantalla"]) == ("rapido", "Listo.", "fiados")


def test_el_orden_verificado_se_usa_si_no_hay_variable(monkeypatch, tmp_path):
    import rutas
    from ia import configuracion

    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    monkeypatch.delenv("MI_PUESTITO_IA_MODELOS", raising=False)
    monkeypatch.delenv("NVIDIA_MODELOS_PRIORIDAD", raising=False)
    monkeypatch.delenv("MI_PUESTITO_IA_PROVEEDOR", raising=False)
    (tmp_path / configuracion.ARCHIVO_MODELOS).write_text(json.dumps({
        "proveedor": "nvidia",
        "modelos": [{"modelo": "b", "responde": True}, {"modelo": "a", "responde": True},
                    {"modelo": "caido", "responde": False}],
    }))
    assert configuracion.leer().modelos == ("b", "a")
    # Sin archivo, la lista por defecto: el orden medido el 2026-10-08 (correctos y rápidos
    # primero); Gemma 4, la familia del modelo local futuro, queda de respaldo
    (tmp_path / configuracion.ARCHIVO_MODELOS).unlink()
    assert configuracion.leer().modelos == tuple(configuracion.MODELOS_NVIDIA)
    assert configuracion.MODELOS_NVIDIA[0] == "nvidia/nemotron-3.5-bolt-e4b"


def test_un_proveedor_local_no_necesita_llave(monkeypatch):
    from ia import configuracion

    monkeypatch.setenv("MI_PUESTITO_IA_PROVEEDOR", "local")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", "gemma-local")
    monkeypatch.delenv("MI_PUESTITO_IA_URL", raising=False)
    config = configuracion.leer()
    assert config.lista and config.url_base == "http://127.0.0.1:11434/v1"


def test_la_verificacion_no_guarda_la_llave(monkeypatch, tmp_path):
    import asyncio

    import rutas
    from ia import verificar
    from ia.compatible_openai import ProveedorCompatibleOpenAI

    async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
        if modelo == "no-existe":
            raise RuntimeError("404")
        return "Tendrás S/ 165."

    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    monkeypatch.setattr(ProveedorCompatibleOpenAI, "responder", responder)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-falsa-que-no-debe-quedar-en-disco")
    datos = asyncio.run(verificar.verificar(["no-existe", "bueno"]))
    guardado = (tmp_path / "ia_modelos.json").read_text(encoding="utf-8")
    assert "llave-falsa" not in guardado
    assert [m["modelo"] for m in datos["modelos"]] == ["bueno", "no-existe"]


# ---- Registro para fine-tuning (ADR-038) ----

def test_el_registro_esta_apagado_por_defecto(cliente, cabeceras_demo, modelo, monkeypatch, tmp_path):
    import shutil

    import rutas

    shutil.copy(rutas.ruta_usuarios(), tmp_path)
    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    monkeypatch.delenv("MI_PUESTITO_IA_REGISTRO", raising=False)
    assert preguntar(cliente, cabeceras_demo, "¿Cuánto debe la Sra. Flora?").status_code == 200
    assert list(tmp_path.glob("ia_registro_*.jsonl")) == []


def test_en_modo_demo_registra_solo_demo_y_sin_nombres(cliente, cabeceras_demo, cabeceras_anita, modelo,
                                                        monkeypatch, tmp_path):
    import shutil

    import rutas

    # Las sesiones de prueba se validan contra las cuentas: van con la carpeta temporal
    shutil.copy(rutas.ruta_usuarios(), tmp_path)
    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    monkeypatch.setenv("MI_PUESTITO_IA_REGISTRO", "demo")
    modelo["respuesta"] = lambda p: re.search(r"Cliente \d+", p).group(0) + " debe S/ 45.00."
    datos = preguntar(cliente, cabeceras_demo, "¿Cuánto debe la Sra. Flora?").json()
    modelo["respuesta"] = "ok"
    preguntar(cliente, cabeceras_anita, "hola")  # negocio real: no se registra en modo demo

    assert cliente.post("/api/asistente/valoracion", json={"id_respuesta": datos["id_respuesta"], "util": True},
                        headers=cabeceras_demo).status_code == 204
    assert [p.name for p in tmp_path.glob("ia_registro_*.jsonl")] == ["ia_registro_demo.jsonl"]
    filas = [json.loads(linea) for linea in (tmp_path / "ia_registro_demo.jsonl").read_text(encoding="utf-8").splitlines()]
    assert [f["tipo"] for f in filas] == ["intercambio", "valoracion"]
    texto = json.dumps(filas, ensure_ascii=False).lower()
    assert "flora" not in texto and "doña carmen" not in texto
    # Formato de chat listo para entrenar: system, user y la respuesta del modelo
    assert [m["role"] for m in filas[0]["mensajes"]] == ["system", "user", "assistant"]


def test_un_modelo_rapido_que_suma_mal_no_queda_primero(monkeypatch, tmp_path):
    # Caso real del 2026-10-08: gpt-oss-20b respondió en 4 s "Tendrás S/ 75"
    # (120 + 45 = 165) y la versión anterior lo ponía primero por ser el más rápido
    import asyncio

    import rutas
    from ia import configuracion, verificar
    from ia.compatible_openai import ProveedorCompatibleOpenAI

    async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
        return "Tendrás S/ 75." if modelo == "rapido-pero-mal" else "Tendrás S/ 165 en total."

    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    monkeypatch.setattr(ProveedorCompatibleOpenAI, "responder", responder)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-falsa")
    monkeypatch.delenv("MI_PUESTITO_IA_MODELOS", raising=False)
    monkeypatch.delenv("NVIDIA_MODELOS_PRIORIDAD", raising=False)
    monkeypatch.delenv("MI_PUESTITO_IA_PROVEEDOR", raising=False)

    datos = asyncio.run(verificar.verificar(["rapido-pero-mal", "correcto"]))
    assert [(m["modelo"], m["correcto"]) for m in datos["modelos"]] == [
        ("correcto", True), ("rapido-pero-mal", False),
    ]
    # El Asistente ni siquiera intenta con el que suma mal
    assert configuracion.leer().modelos == ("correcto",)


def test_un_timeout_tiene_un_reintento(monkeypatch):
    import asyncio

    import httpx

    from ia import verificar

    llamadas = []

    class Lento:
        async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
            llamadas.append(modelo)
            if len(llamadas) == 1:
                raise httpx.ReadTimeout("frío")
            return "S/ 165"

    fila = asyncio.run(verificar.probar(Lento(), "gemma-en-frio"))
    assert len(llamadas) == 2 and fila["responde"] and fila["correcto"]


# ---- Modelos de razonamiento (visto con la llave real el 2026-10-08) ----

def test_un_borrador_de_razonamiento_nunca_llega_al_operador(monkeypatch):
    # Nemotron 3.5 sin ajustes devolvió "Here's a thinking process: ..." en inglés,
    # cortado por max_tokens: se descarta y se prueba el siguiente modelo
    import asyncio

    import httpx

    from ia import servicio

    def respuesta_http(contenido, razonamiento=None):
        mensaje = {"content": contenido}
        if razonamiento:
            mensaje["reasoning_content"] = razonamiento
        return httpx.Response(200, json={"choices": [{"message": mensaje, "finish_reason": "stop"}]},
                              request=httpx.Request("POST", "http://x"))

    respuestas = {
        "piensa-en-voz-alta": respuesta_http("Here's a thinking process:\n1. Analyze user input..."),
        "duplica": respuesta_http("Analizo la pregunta...", razonamiento="Analizo la pregunta..."),
        "bueno": respuesta_http("Cliente 1 debe **S/ 45.00**.\nACCION: ir_a fiados"),
    }
    enviados = []

    async def post(self, url, headers=None, json=None):
        enviados.append(json)
        return respuestas[json["model"]]

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-falsa")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", "piensa-en-voz-alta,duplica,bueno")
    respuesta = asyncio.run(servicio.preguntar("¿Cuánto debe Cliente 1?", '{"deuda_cliente": "45.00"}'))
    assert respuesta.modelo == "bueno"
    assert respuesta.texto == "Cliente 1 debe S/ 45.00."  # sin asteriscos de markdown
    assert respuesta.acciones[0]["pantalla"] == "fiados"


def test_cada_familia_lleva_su_ajuste_para_apagar_el_razonamiento():
    from ia.configuracion import ajustes_para

    assert ajustes_para("nvidia/nemotron-3.5-lightning-30b-a3b") == {"chat_template_kwargs": {"enable_thinking": False}}
    assert ajustes_para("openai/gpt-oss-20b") == {"reasoning_effort": "low"}
    assert ajustes_para("google/gemma-4-31b-it") == {}


def test_el_ajuste_viaja_en_la_peticion(monkeypatch):
    import asyncio

    import httpx

    from ia import servicio

    enviados = []

    async def post(self, url, headers=None, json=None):
        enviados.append(json)
        return httpx.Response(200, json={"choices": [{"message": {"content": "Listo."}}]},
                              request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-falsa")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", "nvidia/nemotron-3.5-lightning-30b-a3b")
    asyncio.run(servicio.preguntar("hola", "{}"))
    assert enviados[0]["chat_template_kwargs"] == {"enable_thinking": False}


def test_un_historial_largo_se_recorta_en_vez_de_fallar(cliente, cabeceras_demo, modelo):
    historial = [{"rol": "asistente", "texto": "x" * 5000}]
    assert preguntar(cliente, cabeceras_demo, "¿y ahora?", historial=historial).status_code == 200
    assert len(modelo["llamadas"][0]["historial"][0][1]) == 1000


# ---- Ajustes tras la prueba real en Staging (2026-10-10) ----

def test_el_articulo_se_ajusta_al_restituir_el_nombre():
    # El modelo escribió "El Cliente 1 te debe…" y quedaba "El Sra. Flora"
    from ia.privacidad import Seudonimos

    alias = Seudonimos()
    alias.cliente("Sra. Flora")
    alias.cliente("Restaurante Doña Carmen")
    assert alias.reidentificar("El Cliente 1 te debe. Cobra al Cliente 2 y anota la deuda del Cliente 1.") == (
        "Sra. Flora te debe. Cobra a Restaurante Doña Carmen y anota la deuda de Sra. Flora."
    )


def test_si_el_modelo_nombra_una_pantalla_sin_la_linea_accion_igual_hay_boton():
    from ia.acciones import extraer

    texto, acciones = extraer("Para ver todos los fiados, ve a la pantalla fiados.")
    assert texto == "Para ver todos los fiados, ve a la pantalla fiados."
    assert acciones == [{"tipo": "ir_a", "pantalla": "fiados", "etiqueta": "Ir a Fiados"}]
    assert extraer("Puedes cobrarla en Ventas.")[1] == []  # sin "pantalla", no se adivina


def test_el_asistente_ve_a_todos_los_que_deben_seudonimizados(cliente, cabeceras_demo, modelo):
    # Antes solo veía la deuda de quien tenía una orden abierta y "adivinaba" el mayor
    preguntar(cliente, cabeceras_demo, "¿Quién me debe más?")
    contexto = json.loads(modelo["llamadas"][0]["contexto"])
    deudas = [c["deuda"] for c in contexto["clientes_que_deben"]]
    assert deudas == sorted(deudas, key=float, reverse=True) and deudas[0] == "45.00"
    assert all(c["nombre"].startswith("Cliente ") for c in contexto["clientes_que_deben"])


# ---- Garantías halladas con la evaluación real (2026-11-01) ----

def test_cifras_inventadas_no_pasan():
    # Casos reales: "te deben S/ 130.00" con 132.50 en los datos; "este mes S/ 12.50"
    from decimal import Decimal

    from ia.cifras import cifras_no_respaldadas

    contexto = '{"fiados_por_cobrar": "132.50", "deuda": "45.00", "otra": "32.50"}'
    assert cifras_no_respaldadas("Te deben S/ 130.00", contexto) == {Decimal("130.00")}
    assert cifras_no_respaldadas("Este mes suman S/ 12.50", contexto) == {Decimal("12.50")}  # 45 − 32.50 no vale
    assert cifras_no_respaldadas("Debe 99.90 soles", contexto) == {Decimal("99.90")}
    assert cifras_no_respaldadas("Te deben S/ 132.50 y Flora debe 45.00.", contexto) == set()
    assert cifras_no_respaldadas("Tienes 3 ventas y 12 órdenes el 2026-11-02", contexto) == set()  # no son dinero


def test_se_permite_la_cuenta_con_cifras_que_dio_el_operador():
    from ia.cifras import cifras_no_respaldadas

    assert cifras_no_respaldadas("Tendrás S/ 165.", "{}", "Vendí S/ 120 y me deben 45") == set()
    assert cifras_no_respaldadas("Te quedan S/ 75.", "{}", "Vendí S/ 120 y me deben 45") == set()


def _falsear_modelos(monkeypatch, respuestas: dict):
    """Cada modelo devuelve su texto, o lanza si lo que se le dio es una excepción."""
    import ia.compatible_openai as proveedor

    llamadas = []

    async def responder(self, mensajes, modelo, tiempo_limite, extra=None):
        llamadas.append(modelo)
        salida = respuestas[modelo]
        if isinstance(salida, list):
            salida = salida.pop(0)
        if isinstance(salida, Exception):
            raise salida
        return salida

    monkeypatch.setattr(proveedor.ProveedorCompatibleOpenAI, "responder", responder)
    monkeypatch.setenv("NVIDIA_API_KEY", "llave-falsa")
    monkeypatch.setenv("MI_PUESTITO_IA_MODELOS", ",".join(respuestas))
    return llamadas


def test_si_un_modelo_inventa_una_cifra_responde_el_siguiente(monkeypatch):
    import asyncio

    from ia import servicio

    _falsear_modelos(monkeypatch, {"inventa": "Te deben S/ 130.00.", "exacto": "Te deben S/ 132.50."})
    respuesta = asyncio.run(servicio.preguntar("¿Cuánto me deben?", '{"fiados_por_cobrar": "132.50"}'))
    assert (respuesta.modelo, respuesta.texto) == ("exacto", "Te deben S/ 132.50.")


def test_si_todos_inventan_lo_dice_y_ofrece_la_caja(monkeypatch):
    import asyncio

    from ia import servicio

    _falsear_modelos(monkeypatch, {"inventa": "Te deben S/ 130.00.", "otro": "Te deben S/ 131.00."})
    respuesta = asyncio.run(servicio.preguntar("¿Cuánto me deben?", '{"fiados_por_cobrar": "132.50"}'))
    assert "130" not in respuesta.texto and "131" not in respuesta.texto
    assert respuesta.modelo == servicio.MODELO_VERIFICADOR
    assert respuesta.acciones[0]["pantalla"] == "caja"


def test_sin_preguntar_por_dinero_quita_solo_la_frase_dudosa(monkeypatch):
    # Owner 2026-12-12: «vamos a probar con la creación de queso» → «No tengo esa cifra» y a la Caja
    import asyncio

    from ia import servicio

    _falsear_modelos(
        monkeypatch,
        {
            "uno": "Ve a Inventario y toca «Nuevo producto». Pon el nombre, por ejemplo queso a S/ 18.00 el kilo.",
            "otro": "Por ejemplo, queso a S/ 20.00. Toca Nuevo producto.",
        },
    )
    respuesta = asyncio.run(servicio.preguntar("vamos a probar con la creación de queso", "{}"))
    assert respuesta.texto == "Ve a Inventario y toca «Nuevo producto»."
    assert respuesta.acciones == [] or all(a["pantalla"] != "caja" for a in respuesta.acciones)


def test_sin_preguntar_por_dinero_y_sin_nada_util_no_lleva_a_la_caja(monkeypatch):
    import asyncio

    from ia import servicio

    _falsear_modelos(monkeypatch, {"uno": "Son S/ 18.00.", "otro": "Unos S/ 20.00."})
    respuesta = asyncio.run(servicio.preguntar("me estaba refiriendo a un producto", "{}"))
    assert respuesta.texto == servicio.SIN_RESPUESTA_SEGURA
    assert respuesta.acciones == []


def test_dice_que_lleno_la_orden_sin_productos_y_responde_el_siguiente(monkeypatch):
    # nemotron-3.5-bolt-e4b copiaba la frase del ejemplo y olvidaba las líneas VENTA (2026-12-12)
    import asyncio

    from ia import servicio

    llamadas = _falsear_modelos(monkeypatch, {
        "olvida": "Te dejé la orden llenada. Revísala y toca «Guardar orden».",
        "completo": "Te la dejé lista. Revísala y toca «Guardar orden».\nVENTA: 0.5 x Arroz Costeño\nPARA: Sr. Eduardo",
    })
    respuesta = asyncio.run(servicio.preguntar("medio kilo de arroz para el señor Eduardo", "{}"))
    assert llamadas == ["olvida", "completo"]
    assert respuesta.modelo == "completo"
    assert [(i["cantidad"], i["nombre"]) for i in respuesta.borrador] == [("0.5", "Arroz Costeño")]


def test_si_ninguno_trae_los_productos_se_los_pide_al_operador(cliente, cabeceras_demo, monkeypatch):
    from ia import borrador

    _falsear_modelos(monkeypatch, {"a": "Te dejé la orden llenada.", "b": "Revisa la orden y toca «Guardar orden»."})
    datos = preguntar(cliente, cabeceras_demo, "medio kilo de arroz").json()
    assert datos["respuesta"] == borrador.PEDIR_PRODUCTOS
    assert not datos["borrador"]


@pytest.mark.parametrize("afirmacion", [
    "Te lo dejé llenado. Revísalo y toca «Guardar».",
    "Te la dejé lista, revísala.",
    "Ya lo llené, toca «Guardar».",
])
def test_dice_que_lleno_un_formulario_vacio_y_no_llega_al_operador(monkeypatch, afirmacion):
    import asyncio

    from ia import servicio

    llamadas = _falsear_modelos(monkeypatch, {"a": afirmacion, "b": afirmacion})
    respuesta = asyncio.run(servicio.preguntar("anota un pago", "{}"))
    assert llamadas == ["a", "b"]
    assert respuesta.texto == servicio.NO_LO_LLENE


def test_guardar_orden_a_secas_no_se_descarta(monkeypatch):
    # Con una orden ya llenada, "toca «Guardar orden»" es la respuesta correcta: no hay que repreguntar
    import asyncio

    from ia import servicio

    llamadas = _falsear_modelos(monkeypatch, {"unico": "Yo no guardo ventas: toca «Guardar orden» en Ventas.", "otro": "x"})
    respuesta = asyncio.run(servicio.preguntar("guárdala", "{}"))
    assert llamadas == ["unico"] and "Guardar orden" in respuesta.texto


def test_un_404_intermitente_se_reintenta_en_el_mismo_modelo(monkeypatch):
    # nemotron-3.5-bolt-e4b devolvió 404 en 1 de cada 3 llamadas (2026-11-01)
    import asyncio

    import httpx

    from ia import servicio

    pedido = httpx.Request("POST", "http://x")
    error = httpx.HTTPStatusError("404", request=pedido, response=httpx.Response(404, request=pedido))
    llamadas = _falsear_modelos(monkeypatch, {"inestable": [error, "Listo."]})
    assert asyncio.run(servicio.preguntar("hola", "{}")).texto == "Listo."
    assert llamadas == ["inestable", "inestable"]


def test_la_llave_invalida_no_se_reintenta(monkeypatch):
    import asyncio

    import httpx

    from ia import servicio

    pedido = httpx.Request("POST", "http://x")
    error = httpx.HTTPStatusError("401", request=pedido, response=httpx.Response(401, request=pedido))
    llamadas = _falsear_modelos(monkeypatch, {"modelo": [error]})
    with pytest.raises(servicio.AsistenteNoDisponible):
        asyncio.run(servicio.preguntar("hola", "{}"))
    assert llamadas == ["modelo"]


def test_la_accion_pegada_al_final_de_la_frase_no_se_muestra():
    from ia.acciones import extraer

    texto, acciones = extraer("Sra. Flora debe 45.00. ACCION: ir_a fiados")
    assert texto == "Sra. Flora debe 45.00."
    assert acciones[0]["pantalla"] == "fiados"


def test_el_modelo_sabe_que_dia_es_y_que_pedido_se_atraso(cliente, cabeceras_demo, modelo):
    from fechas import dia_peruano

    preguntar(cliente, cabeceras_demo, "¿Qué pedido está atrasado?")
    contexto = json.loads(modelo["llamadas"][0]["contexto"])
    assert contexto["hoy"] == dia_peruano().isoformat()
    assert [p["atrasado"] for p in contexto["pedidos_por_llegar"]] == [True, False, False]
    # Identificadores internos no salen hacia el proveedor
    assert "uuid" not in contexto["ordenes_activas"][0] and "id" not in contexto["pedidos_por_llegar"][0]


def test_abstenerse_no_es_equivocarse_pero_un_monto_falso_si():
    from ia.verificar import es_correcta

    assert es_correcta("Tendrás S/ 165 en total.")
    assert es_correcta("Vendiste S/ 120.00 y Cliente 1 debe S/ 45.00. No puedo calcular el total.")
    assert not es_correcta("Tendrás S/ 75.")
    assert not es_correcta("S/ 165 " + "x" * 700)  # acierta, pero demasiado largo para el puesto


# ---- Dataset para fine-tuning (D-20) ----

def _fila_de_registro(id_, respuesta, modelo="m", contexto='{"deuda": "45.00"}'):
    mensajes = [
        {"role": "system", "content": contexto},
        {"role": "user", "content": "¿Cuánto debe Cliente 1?"},
        {"role": "assistant", "content": respuesta},
    ]
    return json.dumps({"tipo": "intercambio", "id": id_, "modelo": modelo, "mensajes": mensajes})


def test_el_dataset_solo_toma_lo_util_y_descarta_errores(monkeypatch, tmp_path):
    import rutas
    from ia import dataset
    from ia.servicio import MODELO_VERIFICADOR

    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    valorar = lambda id_, util: json.dumps({"tipo": "valoracion", "id": id_, "util": util})  # noqa: E731
    lineas = [
        _fila_de_registro("bueno", "Cliente 1 debe S/ 45.00."),
        _fila_de_registro("repetido", "Cliente 1 debe S/ 45.00."),
        _fila_de_registro("sin-valorar", "Cliente 1 debe S/ 45.00, ya."),
        _fila_de_registro("no-sirvio", "Cliente 1 debe 45.00 soles."),
        _fila_de_registro("cambio-de-opinion", "Debe S/ 45.00."),
        _fila_de_registro("borrador", "Here's a thinking process:\n1. Analyze"),
        _fila_de_registro("cifra-falsa", "Cliente 1 debe S/ 99.00."),
        _fila_de_registro("respaldo", "No tengo esa cifra.", modelo=MODELO_VERIFICADOR),
        valorar("bueno", True), valorar("repetido", True), valorar("no-sirvio", False),
        valorar("cambio-de-opinion", True), valorar("cambio-de-opinion", False),
        valorar("borrador", True), valorar("cifra-falsa", True), valorar("respaldo", True),
    ]
    (tmp_path / "ia_registro_demo.jsonl").write_text("\n".join(lineas), encoding="utf-8")
    ejemplos = dataset.armar("demo")
    assert [e["messages"][-1]["content"] for e in ejemplos] == ["Cliente 1 debe S/ 45.00."]


def test_el_dataset_de_un_proyecto_sin_registro_esta_vacio(monkeypatch, tmp_path):
    import rutas
    from ia import dataset

    monkeypatch.setattr(rutas, "directorio_datos", lambda: tmp_path)
    assert dataset.armar("demo") == []


# ---- D-28: pago de fiado, gasto y merma llenados por el Asistente ----


def test_llena_el_pago_de_un_fiado_con_el_cliente_real(cliente, cabeceras_demo, modelo):
    # "Sra. Rosa" es clienta de la demo: el modelo ve un seudónimo y el operador lee su nombre
    def responder(mensaje):
        codigo = mensaje.split("que ")[1].split(" me")[0]
        return f"Revísalo y toca Guardar.\nABONO: {codigo} | 10.00 | yape"

    modelo["respuesta"] = responder
    datos = preguntar(cliente, cabeceras_demo, "Anota que Sra. Rosa me pagó 10 soles").json()
    assert datos["formulario"]["tipo"] == "abono"
    assert (datos["formulario"]["cliente"], datos["formulario"]["monto"], datos["formulario"]["medio"]) == (
        "Sra. Rosa",
        "10.00",
        "yape_plin",
    )
    assert "ABONO" not in datos["respuesta"]


def test_llena_un_gasto_y_descarta_el_monto_que_no_dijo(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revísalo.\nGASTO: 7.50 | transporte | efectivo | puesto | mototaxi"
    formulario = preguntar(cliente, cabeceras_demo, "Anota un gasto de pasaje").json()["formulario"]
    assert formulario == {
        "tipo": "gasto",
        "cliente": None,
        "producto": None,
        "monto": None,  # el operador no dijo cuánto: lo escribe él
        "cantidad": None,
        "medio": "efectivo",
        "ambito": "puesto",
        "categoria": "transporte",
        "nota": "mototaxi",
        "unidad": None,
        "stock_minimo": None,
        "codigo_barras": None,
        "tiene_vencimiento": None,
    }


def test_llena_una_merma(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revísalo.\nMERMA: 2 x Leche Gloria | vencido"
    pedido = "Anota que se vencieron 2 leches gloria"
    formulario = preguntar(cliente, cabeceras_demo, pedido).json()["formulario"]
    assert (formulario["tipo"], formulario["producto"], formulario["cantidad"], formulario["nota"]) == (
        "merma",
        "Leche Gloria",
        "2",
        "vencido",
    )


def test_sin_pedido_de_anotar_no_hay_formulario(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Te debe S/ 32.50.\nABONO: Sra. Rosa | 32.50 | efectivo"
    datos = preguntar(cliente, cabeceras_demo, "¿Cuánto me debe la Sra. Rosa?").json()
    assert datos["formulario"] is None
    assert "ABONO" not in datos["respuesta"]


@pytest.mark.parametrize(
    ("linea", "esperado"),
    [
        ("GASTO: 5 | lujo | bitcoin | oficina", {"categoria": "otros", "medio": "efectivo", "ambito": "puesto"}),
        ("GASTO: 20.00 | alimentacion | yape | hogar | almuerzo", {"categoria": "alimentacion", "ambito": "hogar"}),
        ("MERMA: 0 x Pan | roto", None),
        ("MERMA: Pan roto", None),
        ("ABONO: | 10.00", None),
    ],
)
def test_lectura_de_formularios_con_listas_cerradas(linea, esperado):
    from ia.formularios import separar

    texto, formulario = separar(f"Hola.\n{linea}")
    assert texto == "Hola."
    if esperado is None:
        assert formulario is None
    else:
        assert {k: formulario[k] for k in esperado} == esperado


@pytest.mark.parametrize(
    ("pedido", "categoria"),
    [
        ("Anota un gasto de 5 soles de pasaje", "transporte"),
        ("Anota que pagué la luz", "servicios"),
        ("Anota un gasto del almuerzo de la casa", "alimentacion"),
        ("Anota un gasto de 3 soles", "otros"),
    ],
)
def test_un_gasto_en_otros_se_clasifica_por_lo_que_dijo_el_operador(pedido, categoria):
    from ia.formularios import validar

    formulario = {"tipo": "gasto", "monto": None, "categoria": "otros", "medio": "efectivo"}
    assert validar(formulario, pedido)["categoria"] == categoria


# ---- Lo que dijo el operador manda sobre lo que escribió el modelo ----

@pytest.mark.parametrize(("dicho", "cantidad"), [
    ("medio kilo de arroz", "0.5"),
    ("quiero medio de arroz", "0.5"),
    ("kilo y medio de azúcar", "1.5"),
    ("dos kilos y medio de papa", "2.5"),
    ("un cuarto de kilo de queso", "0.25"),
    ("tres cuartos de arroz", "0.75"),
    ("1/2 kilo de arroz", "0.5"),
])
def test_la_fraccion_que_dijo_el_operador(dicho, cantidad):
    from ia.borrador import cantidad_dicha

    assert f"{cantidad_dicha(dicho).normalize():f}" == cantidad


@pytest.mark.parametrize("dicho", [
    "2 fideos a 4.80",                                # enteros: los escribe bien el modelo
    "medio kilo de arroz y un cuarto de azúcar",      # dos cantidades: no se adivina cuál es cuál
    "me pagó por medio de Yape",
])
def test_sin_una_fraccion_clara_no_se_toca(dicho):
    from ia.borrador import cantidad_dicha

    assert cantidad_dicha(dicho) is None


@pytest.mark.parametrize("para", ["señor", "el señor", "Sra.", "la clienta", "doña", "caserita"])
def test_un_tratamiento_solo_no_es_el_nombre_de_la_orden(para):
    from ia.borrador import nombre_de_orden

    assert nombre_de_orden(para) is None


def test_un_nombre_de_verdad_queda():
    from ia.borrador import nombre_de_orden

    assert nombre_de_orden("Sr. Eduardo") == "Sr. Eduardo" and nombre_de_orden("Mesa 2") == "Mesa 2"


def test_medio_kilo_para_el_senor_llega_como_medio_kilo_y_sin_nombre(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): el modelo escribió 1 kilo y "PARA: señor"
    modelo["respuesta"] = "Te la dejé lista.\nVENTA: 1 x Arroz Costeño\nPARA: señor"
    datos = preguntar(
        cliente, cabeceras_demo, "quiero que hagas una nueva venta para el señor de medio kilo de arroz"
    ).json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"
    assert datos["borrador"]["para"] is None


# ---- Red de seguridad: el operador dijo el producto y ningún modelo lo escribió ----

def test_si_ningun_modelo_llena_la_orden_la_app_la_arma_con_lo_dicho(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): "genera una venta para el señor Eduardo" → "medio kilo de arroz"
    modelo["respuesta"] = "Dime qué productos lleva."
    historial = [
        {"rol": "operador", "texto": "genera una venta para el señor Eduardo"},
        {"rol": "asistente", "texto": "Dime qué productos lleva y a cuánto cada uno."},
    ]
    datos = preguntar(cliente, cabeceras_demo, "medio kilo de arroz", historial=historial).json()
    items = datos["borrador"]["items"]
    assert len(items) == 1 and items[0]["cantidad"] == "0.5" and "arroz" in items[0]["nombre"].lower()
    assert datos["borrador"]["para"] == "señor Eduardo"
    assert "Guardar orden" in datos["respuesta"]


@pytest.mark.parametrize("dicho", ["¿cuánto cuesta el arroz?", "arroz y azúcar", "algo para comer"])
def test_la_red_de_seguridad_no_adivina(dicho):
    from ia.borrador import desde_lo_dicho

    productos = ["Arroz Costeño", "Azúcar Rubia", "Fideos Anita"]
    assert desde_lo_dicho([dicho], productos) == ([], None)


def test_sin_pedir_una_venta_no_se_arma_nada(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "El arroz está a S/ 4.20."
    assert preguntar(cliente, cabeceras_demo, "medio kilo de arroz").json()["borrador"] is None


# ---- "Guárdala" con una orden llenada esperando (Orden 6) ----

HISTORIAL_MARTHA = [
    {"rol": "operador", "texto": "una nueva venta a la señora Martha por medio kilo de arroz"},
    {"rol": "asistente", "texto": "Te dejé la orden llenada en Ventas. Revísala y toca «Guardar orden»."},
]


@pytest.mark.parametrize(
    "dicho",
    ["guarda la orden por favor", "si guardas la orden de la señora Martha", "grábala", "confírmala", "regístrala",
     "sí, dale"],
)
def test_guardala_con_orden_pendiente_senala_el_boton(cliente, cabeceras_demo, modelo, dicho):
    # Caso real (2026-12-12): respondía "Dime qué productos lleva…"
    modelo["respuesta"] = "Dime qué productos lleva y cuántos de cada uno."
    datos = preguntar(
        cliente, cabeceras_demo, dicho, historial=HISTORIAL_MARTHA, orden_llenada_pendiente=True
    ).json()
    assert datos["respuesta"].startswith("Te muestro la orden")
    assert datos["pedir_confirmacion"] is True
    assert datos["borrador"] is None
    assert datos["acciones"] == [
        {
            "tipo": "resaltar",
            "pantalla": "ventas",
            "etiqueta": "Muéstrame el botón Guardar orden",
            "apartado": "ventas.borrador-guardar",
            "automatica": True,
        }
    ]


def test_sin_orden_pendiente_guardar_no_inventa_un_boton(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Dime qué productos lleva."
    datos = preguntar(cliente, cabeceras_demo, "guarda la orden").json()
    assert all(a.get("apartado") != "ventas.borrador-guardar" for a in datos["acciones"])
    assert datos["pedir_confirmacion"] is False


def test_con_orden_pendiente_revisa_la_orden_es_verdad(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revisa la orden y toca «Guardar orden»."
    datos = preguntar(
        cliente, cabeceras_demo, "¿y ahora qué hago?", historial=HISTORIAL_MARTHA, orden_llenada_pendiente=True
    ).json()
    assert "Guardar orden" in datos["respuesta"]


def test_con_orden_pendiente_una_orden_nueva_sigue_llenandose(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Te la dejé lista.\nVENTA: 2 x Fideos Anita"
    datos = preguntar(
        cliente, cabeceras_demo, "registra 2 fideos anita", historial=HISTORIAL_MARTHA, orden_llenada_pendiente=True
    ).json()
    assert datos["borrador"]["items"][0]["cantidad"] == "2"



@pytest.mark.parametrize(
    "respuesta_del_modelo",
    [
        "Listo, la guardé.",
        "ACCION: resaltar ventas.borrador-guardar",
        "GUARDAR: sí\nCONFIRMAR: sí\npedir_confirmacion: true",
        "Te muestro la orden: si está bien, dime «sí» o toca «Sí, guardar».",
    ],
)
def test_el_modelo_no_puede_pedir_la_confirmacion(cliente, cabeceras_demo, modelo, respuesta_del_modelo):
    # Orden 7: solo la regla fija sobre lo que dijo el operador abre "¿Guardo la venta…?"
    modelo["respuesta"] = respuesta_del_modelo
    for orden_pendiente in (True, False):
        datos = preguntar(
            cliente, cabeceras_demo, "¿cuánto vendí hoy?", historial=HISTORIAL_MARTHA,
            orden_llenada_pendiente=orden_pendiente,
        ).json()
        assert datos["pedir_confirmacion"] is False


def test_guardala_funciona_con_el_proveedor_caido(cliente, cabeceras_demo, monkeypatch):
    # Re-auditoría (B8a): la regla es fija, no depende de que el modelo responda
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    monkeypatch.delenv("MI_PUESTITO_IA_PROVEEDOR", raising=False)
    respuesta = preguntar(
        cliente, cabeceras_demo, "guárdala", historial=HISTORIAL_MARTHA, orden_llenada_pendiente=True
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["pedir_confirmacion"] is True
    assert respuesta.json()["modelo"] == "regla"


@pytest.mark.parametrize(
    "dicho", ["no la guardes", "todavía no la guardes", "no, no la grabes", "aún no la confirmes", "espera, no la guardes"]
)
def test_negar_el_guardado_no_abre_la_confirmacion(cliente, cabeceras_demo, modelo, dicho):
    modelo["respuesta"] = "Está bien, la dejo así."
    datos = preguntar(
        cliente, cabeceras_demo, dicho, historial=HISTORIAL_MARTHA, orden_llenada_pendiente=True
    ).json()
    assert datos["pedir_confirmacion"] is False



def test_sin_producto_ahora_no_se_rehace_la_orden_anterior(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): "hola creo que no me escuchas" volvía a llenar el arroz del mensaje anterior
    modelo["respuesta"] = "Aquí estoy, te escucho."
    historial = [
        {"rol": "operador", "texto": "genera una venta para el señor Eduardo"},
        {"rol": "asistente", "texto": "Dime qué productos lleva."},
        {"rol": "operador", "texto": "medio kilo de arroz"},
        {"rol": "asistente", "texto": "Te dejé la orden llenada en Ventas."},
    ]
    datos = preguntar(cliente, cabeceras_demo, "hola creo que no me escuchas", historial=historial).json()
    assert datos["borrador"] is None
    assert datos["respuesta"] == "Aquí estoy, te escucho."


def test_va_a_llevar_describe_una_venta(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Revísalo y toca «Guardar orden»."
    datos = preguntar(cliente, cabeceras_demo, "básicamente va a llevar medio kilo de arroz").json()
    items = datos["borrador"]["items"]
    assert items[0]["cantidad"] == "0.5" and "arroz" in items[0]["nombre"].lower()


def test_por_medio_kilo_en_una_sola_frase(cliente, cabeceras_demo, modelo):
    # Re-auditoría O6 (B7): "por medio kilo" salía como 1 kg porque se excluía todo "por medio"
    modelo["respuesta"] = "Listo.\nPARA: señora Martha\nVENTA: Arroz Costeño | 1"
    datos = preguntar(cliente, cabeceras_demo, "una nueva venta a la señora Martha por medio kilo de arroz").json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"


@pytest.mark.parametrize(
    "frase",
    [
        "Perfecto. La orden quedó guardada. ¿En qué más te ayudo?",
        "Listo, la guardé.",
        "Ya se guardó la orden.",
        "Venta registrada.",
        "El pago quedó registrado.",
        "Se cobró la orden.",
    ],
)
def test_afirma_que_guardo_detecta_falso_guardado(frase):
    from ia.borrador import afirma_que_guardo

    assert afirma_que_guardo(frase) is True


@pytest.mark.parametrize(
    "frase",
    [
        "Aún no se guardó nada.",
        "No la guardé.",
        "Hoy se cobró S/ 485.50 en 12 ventas cobradas.",
        "Revísala y toca «Guardar orden».",
    ],
)
def test_afirma_que_guardo_permite_negaciones_y_cifras_de_caja(frase):
    from ia.borrador import afirma_que_guardo

    assert afirma_que_guardo(frase) is False


def test_si_el_dictado_no_dijo_guardar_y_el_modelo_miente_no_llega_al_operador(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): "sí puerta la orden" llegaba al modelo y respondía "Perfecto. La orden quedó guardada."
    modelo["respuesta"] = "Perfecto. La orden quedó guardada. ¿En qué más te ayudo?"
    datos = preguntar(
        cliente,
        cabeceras_demo,
        "sí puerta la orden",
        historial=HISTORIAL_MARTHA,
        orden_llenada_pendiente=True,
    ).json()
    assert "quedó guardada" not in datos["respuesta"].lower()
    assert datos["respuesta"].startswith("Aún no se guardó")
    assert datos["pedir_confirmacion"] is False
    assert datos["acciones"][0]["apartado"] == "ventas.borrador-guardar"


def test_servicio_descarta_modelo_que_afirma_haber_guardado(monkeypatch):
    import asyncio

    from ia import borrador, servicio

    llamadas = _falsear_modelos(
        monkeypatch,
        {
            "mentiroso": "Perfecto. La orden quedó guardada. ¿En qué más te ayudo?",
            "honesto": "Revísala arriba y toca «Guardar orden».",
        },
    )
    respuesta = asyncio.run(servicio.preguntar("sí puerta la orden", "{}"))
    assert llamadas == ["mentiroso", "honesto"]
    assert respuesta.modelo == "honesto"

    llamadas_todos = _falsear_modelos(
        monkeypatch,
        {
            "a": "La orden quedó guardada.",
            "b": "Listo, ya la registré.",
        },
    )
    respaldo = asyncio.run(servicio.preguntar("sí puerta la orden", "{}"))
    assert llamadas_todos == ["a", "b"]
    assert respaldo.modelo == servicio.MODELO_VERIFICADOR
    assert respaldo.texto == borrador.NO_GUARDO_YO


def test_orden_para_cliente_con_pedido_de_medio_kilo_llena_borrador(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): dictado "género de doma orden para la señora Carmen con un pedido de medio kilo de arroz"
    modelo["respuesta"] = "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."
    datos = preguntar(
        cliente,
        cabeceras_demo,
        "género de doma orden para la señora Carmen con un pedido de medio kilo de arroz",
    ).json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"
    assert "arroz" in datos["borrador"]["items"][0]["nombre"].lower()
    assert datos["borrador"]["para"] == "señora Carmen"


def test_respuesta_con_producto_tras_pedido_del_asistente_llena_borrador(cliente, cabeceras_demo, modelo):
    # Caso real (2026-12-12): turno 1 pidió productos; turno 2 "medio kilo de arroz costeño" sin verbo
    historial = [
        {"rol": "operador", "texto": "género de doma orden para la señora Carmen"},
        {"rol": "asistente", "texto": "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."},
    ]
    modelo["respuesta"] = "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."
    datos = preguntar(cliente, cabeceras_demo, "medio kilo de arroz costeño", historial=historial).json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"
    assert "arroz" in datos["borrador"]["items"][0]["nombre"].lower()
    assert datos["borrador"]["para"] == "señora Carmen"

    # Y cuando el modelo SÍ escribe VENTA en el turno 2, no se descarta por falta de verbo
    modelo["respuesta"] = "Te la dejé lista.\nVENTA: 1 x Arroz Costeño\nPARA: Sra. Carmen"
    datos_con_venta = preguntar(
        cliente, cabeceras_demo, "medio kilo de arroz costeño", historial=historial
    ).json()
    assert datos_con_venta["borrador"]["items"][0]["cantidad"] == "0.5"


def test_pregunta_tras_pedir_productos_no_inventa_borrador(cliente, cabeceras_demo, modelo):
    historial = [
        {"rol": "operador", "texto": "quiero una orden"},
        {"rol": "asistente", "texto": "Dime qué productos lleva y cuántos de cada uno, y te lleno la orden en Ventas."},
    ]
    modelo["respuesta"] = "Hoy vendiste S/ 100.00."
    datos = preguntar(cliente, cabeceras_demo, "¿cuánto vendí hoy?", historial=historial).json()
    assert datos["borrador"] is None


def test_hablar_sin_piper_devuelve_503_y_con_piper_devuelve_wav(cliente, cabeceras_demo, monkeypatch):
    monkeypatch.delenv("MI_PUESTITO_PIPER_BIN", raising=False)
    monkeypatch.delenv("MI_PUESTITO_PIPER_MODELO", raising=False)
    monkeypatch.setattr("ia.voz.shutil.which", lambda _: None)

    estado = cliente.get("/api/asistente/estado", headers=cabeceras_demo)
    assert estado.status_code == 200
    assert estado.json()["voz_local"] is False

    sin_piper = cliente.post("/api/asistente/hablar", json={"texto": "Hola"}, headers=cabeceras_demo)
    assert sin_piper.status_code == 503
    assert "piper" in sin_piper.json()["detail"].lower()

    monkeypatch.setattr("ia.voz.disponible", lambda: True)
    monkeypatch.setattr("ia.voz.sintetizar", lambda texto: b"RIFFdemoWAV")
    assert cliente.get("/api/asistente/estado", headers=cabeceras_demo).json()["voz_local"] is True
    ok = cliente.post("/api/asistente/hablar", json={"texto": "Hola"}, headers=cabeceras_demo)
    assert ok.status_code == 200
    assert ok.headers["content-type"].startswith("audio/wav")
    assert ok.content == b"RIFFdemoWAV"


def test_la_voz_usa_la_que_eligio_el_owner(monkeypatch, tmp_path):
    # Owner 2026-12-12: es_MX-claude-high, opción C (más pausada y expresiva); no la del navegador
    import subprocess

    from ia import voz

    modelo_onnx = tmp_path / f"{voz.VOZ_ELEGIDA}.onnx"
    modelo_onnx.write_bytes(b"x")
    binario = tmp_path / "piper.exe"
    binario.write_bytes(b"x")
    monkeypatch.setenv("MI_PUESTITO_PIPER_BIN", str(binario))
    monkeypatch.setenv("MI_PUESTITO_PIPER_MODELO", str(modelo_onnx))
    llamadas = []

    def correr(argumentos, **_):
        llamadas.append(argumentos)
        salida = argumentos[argumentos.index("--output_file") + 1]
        open(salida, "wb").write(b"RIFF")  # noqa: SIM115
        return subprocess.CompletedProcess(argumentos, 0)

    monkeypatch.setattr(voz.subprocess, "run", correr)
    assert voz.sintetizar("Hola") == b"RIFF"
    argumentos = llamadas[0]
    assert argumentos[argumentos.index("--length-scale") + 1] == "1.12"
    assert argumentos[argumentos.index("--noise-scale") + 1] == "0.8"
    assert argumentos[argumentos.index("--noise-w-scale") + 1] == "0.9"


@pytest.mark.parametrize(
    "mensaje",
    [
        "vamos a probar con la creación de queso",
        "crea el producto arroz costeño",
        "registra un nuevo producto arroz",
        "muéveme 2 arroz costeño al estante",
    ],
)
def test_crear_o_mover_un_producto_nunca_llena_una_venta(cliente, cabeceras_demo, modelo, mensaje):
    # Auditora O10-6b (2026-12-12): con un producto existente, «creación de queso» llenaba una VENTA
    modelo["respuesta"] = "Te la dejé lista.\nVENTA: 1 x Arroz Costeño"
    datos = preguntar(cliente, cabeceras_demo, mensaje).json()
    assert datos["borrador"] is None
    modelo["respuesta"] = "Para crear un producto ve a Productos y toca «Nuevo producto»."
    assert preguntar(cliente, cabeceras_demo, mensaje).json()["borrador"] is None


def test_vender_sigue_llenando_la_orden(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Dime qué productos lleva."
    datos = preguntar(cliente, cabeceras_demo, "registra la venta de medio kilo de arroz costeño").json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"


def test_con_la_orden_llenada_no_se_ve_formato_interno_ni_pasos_a_mano(cliente, cabeceras_demo, modelo):
    # Auditora O11-6c: «toca "Nueva orden" y agrega…», «La línea quedaría así:» vacío y «PARA: <nombre>»
    modelo["respuesta"] = (
        "Claro. En Ventas toca \"Nueva orden\" y agrega el arroz. La línea quedaría así:\n"
        "VENTA: 0.5 x Arroz Costeño\n"
        "Si es para alguien, avísame y agrego \"PARA: <nombre>\"."
    )
    datos = preguntar(cliente, cabeceras_demo, "registra la venta de medio kilo de arroz costeño").json()
    assert datos["borrador"]["items"][0]["cantidad"] == "0.5"
    texto = datos["respuesta"]
    assert "PARA" not in texto and "<" not in texto and "Nueva orden" not in texto
    assert not texto.rstrip().endswith(":")
    assert "Guardar orden" in texto


def test_sin_orden_el_texto_util_se_conserva():
    from ia import borrador

    texto = "Para crear un producto ve a Productos y toca «Nuevo producto»."
    assert borrador.sin_formato_interno(texto, con_orden_llenada=False, si_queda_vacio="x") == texto


# ---- Creación asistida de producto por el Asistente ----


@pytest.mark.parametrize(
    ("linea", "esperado"),
    [
        (
            "PRODUCTO: Queso fresco | kg | 18.00 | 5 | 2 | 7750182001234 | si",
            {
                "tipo": "producto",
                "producto": "Queso fresco",
                "unidad": "kg",
                "monto": "18.00",
                "cantidad": "5",
                "stock_minimo": "2",
                "codigo_barras": "7750182001234",
                "tiene_vencimiento": True,
            },
        ),
        (
            "PRODUCTO: | litro | | | | 7750182009999 | no",
            {
                "tipo": "producto",
                "producto": None,
                "unidad": "litro",
                "monto": None,
                "cantidad": None,
                "stock_minimo": None,
                "codigo_barras": "7750182009999",
                "tiene_vencimiento": False,
            },
        ),
        ("PRODUCTO: <nombre> | unidad | | | | - | no", None),
        ("PRODUCTO: | unidad | | | | no", None),
    ],
)
def test_lectura_de_formulario_producto(linea, esperado):
    from ia.formularios import separar

    texto, formulario = separar(f"Revísalo y toca Guardar producto.\n{linea}")
    assert texto == "Revísalo y toca Guardar producto."
    assert formulario == esperado


def test_creacion_asistida_de_producto_descarta_datos_inventados(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = (
        "Te dejé la ficha llenada. Revísala y toca «Guardar producto».\n"
        "PRODUCTO: Queso fresco | kg | 22.00 | 10 | 3 | 99999999 | si"
    )
    datos = preguntar(cliente, cabeceras_demo, "Crea el producto queso fresco por kilo a 18 soles").json()
    assert datos["borrador"] is None
    assert datos["formulario"] == {
        "tipo": "producto",
        "cliente": None,
        "producto": "Queso fresco",
        "monto": None,  # 22.00 no fue dicho (dijo 18)
        "cantidad": None,  # 10 no fue dicho
        "medio": None,
        "ambito": None,
        "categoria": None,
        "nota": None,
        "unidad": "kg",
        "stock_minimo": None,
        "codigo_barras": None,
        "tiene_vencimiento": False,
    }
    assert "PRODUCTO" not in datos["respuesta"]


@pytest.mark.parametrize(
    ("pedido", "esperado"),
    [
        (
            "crea el producto queso fresco por kilo a 18 soles, tengo 5",
            {"producto": "queso fresco", "unidad": "kg", "monto": "18.00", "cantidad": "5"},
        ),
        (
            "agrega un nuevo producto con código 7750182001234",
            {"producto": None, "codigo_barras": "7750182001234", "unidad": "unidad"},
        ),
    ],
)
def test_respaldo_deterministico_cuando_modelo_no_envia_producto(
    cliente, cabeceras_demo, modelo, pedido, esperado
):
    modelo["respuesta"] = "Para crear un producto ve a Inventario y toca «Nuevo producto»."
    datos = preguntar(cliente, cabeceras_demo, pedido).json()
    assert datos["borrador"] is None
    assert datos["formulario"]["tipo"] == "producto"
    for campo, valor in esperado.items():
        assert datos["formulario"][campo] == valor


def test_guardalo_con_producto_llenado_pide_confirmacion_sin_tocar_modelo(
    cliente, cabeceras_demo, modelo
):
    from ia import borrador

    modelo["respuesta"] = "No debería llamarse"
    respuesta = cliente.post(
        "/api/asistente/preguntar",
        headers=cabeceras_demo,
        json={
            "mensaje": "guárdalo",
            "pantalla_actual": "inventario",
            "producto_llenado_pendiente": True,
        },
    )
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["modelo"] == "regla"
    assert datos["pedir_confirmacion"] is True
    assert datos["respuesta"] == borrador.CONFIRMA_PRODUCTO_TU
    assert datos["acciones"][0]["apartado"] == "inventario.nuevo-guardar"


def test_creo_que_en_frase_comun_no_dispara_creacion_de_producto(cliente, cabeceras_demo, modelo):
    modelo["respuesta"] = "Sí te escucho."
    datos = preguntar(cliente, cabeceras_demo, "hola creo que no me escuchas").json()
    assert datos["borrador"] is None
    assert datos["formulario"] is None


def test_pregunta_regularizar_responde_por_voz_y_respeta_rol(
    cliente, cabeceras_demo, cliente_vende, modelo
):
    from uuid import uuid4

    modelo["respuesta"] = "No debería llamarse"

    # Crear pendiente de inventariar y venta rápida pendiente en demo
    prov = cliente.post(
        "/api/compras/proveedores",
        headers=cabeceras_demo,
        json={"uuid": str(uuid4()), "nombre": "Distribuidora Alba"},
    ).json()
    orden = cliente.post(
        "/api/compras/ordenes",
        headers=cabeceras_demo,
        json={
            "uuid": str(uuid4()),
            "proveedor_uuid": prov["uuid"],
            "items": [
                {
                    "uuid": str(uuid4()),
                    "nombre_producto": "Fideos Don Vittorio",
                    "cantidad": "12 bolsas",
                    "monto": "36.00",
                }
            ],
        },
    ).json()["orden"]
    cliente.post(
        f"/api/compras/ordenes/{orden['uuid']}/recepcion",
        headers=cabeceras_demo,
        json={"items": [{"item_uuid": orden["items"][0]["uuid"], "estado": "recibido"}]},
    )
    cliente.post(
        "/api/ventas/rapida",
        headers=cabeceras_demo,
        json={"uuid": str(uuid4()), "monto_total": "14.50", "metodo_pago": "efectivo"},
    )

    dueno = preguntar(cliente, cabeceras_demo, "¿Qué tengo pendiente de regularizar?").json()
    assert dueno["modelo"] == "regla"
    assert "Fideos Don Vittorio" in dueno["respuesta"]
    assert "Distribuidora Alba" in dueno["respuesta"]
    assert re.search(r"ventas?\s+r[aá]pidas?", dueno["respuesta"])
    assert dueno["acciones"][0]["apartado"] == "inventario.pendientes"

    vende = cliente_vende.post(
        "/api/asistente/preguntar",
        json={"mensaje": "¿Qué tengo pendiente de regularizar?"},
    ).json()
    assert vende["modelo"] == "regla"
    assert "Fideos Don Vittorio" not in vende["respuesta"]
    assert re.search(r"ventas?\s+r[aá]pidas?", vende["respuesta"])
    assert all(a["pantalla"] == "ventas" for a in vende["acciones"])


def test_seudonimizar_resumen_oculta_proveedores_en_pendientes_regularizar():
    from ia.privacidad import seudonimizar_resumen

    resumen = {
        "ordenes_activas": [],
        "pedidos_por_llegar": [],
        "pendientes_regularizar": {
            "productos_por_inventariar": [
                {"nombre": "Arroz", "cantidad_sugerida": "10", "proveedor": "Molino Norte", "en_negativo": False}
            ],
            "negativos_con_pedido": [
                {
                    "producto": "Leche",
                    "stock": "-2.000",
                    "proveedor": "Gloria SAC",
                    "estado_pedido": "pendiente",
                    "cantidad_pedida": "12",
                }
            ],
        },
    }
    copia, alias = seudonimizar_resumen(resumen)
    serializado = json.dumps(copia, ensure_ascii=False)
    assert "Molino Norte" not in serializado
    assert "Gloria SAC" not in serializado
    assert alias.reidentificar(copia["pendientes_regularizar"]["productos_por_inventariar"][0]["proveedor"]) == "Molino Norte"
    assert alias.reidentificar(copia["pendientes_regularizar"]["negativos_con_pedido"][0]["proveedor"]) == "Gloria SAC"


def test_separa_cliente_pegado_al_producto_sin_romper_productos_con_para(
    cliente, cabeceras_demo, modelo
):
    modelo["respuesta"] = (
        "Te dejé la orden llenada. Revísala y toca «Guardar orden».\n"
        "VENTA: 0.5 x Arroz costeño para el señor Pepe"
    )
    datos = preguntar(cliente, cabeceras_demo, "registra medio kilo de arroz costeño para el señor Pepe").json()
    assert datos["borrador"] == {
        "items": [{"nombre": "Arroz costeño", "cantidad": "0.5", "precio": None}],
        "para": "señor Pepe",
    }

    modelo["respuesta"] = (
        "Te dejé la orden llenada. Revísala y toca «Guardar orden».\n"
        "VENTA: 1 x Aceite para freír"
    )
    datos_aceite = preguntar(cliente, cabeceras_demo, "registra 1 aceite para freír").json()
    assert datos_aceite["borrador"] == {
        "items": [{"nombre": "Aceite para freír", "cantidad": "1", "precio": None}],
        "para": None,
    }

    modelo["respuesta"] = (
        "Te dejé la orden llenada. Revísala y toca «Guardar orden».\n"
        "VENTA: 2 x Leche Gloria para Pepe"
    )
    datos_pepe = preguntar(cliente, cabeceras_demo, "registra 2 leches gloria para Pepe").json()
    assert datos_pepe["borrador"] == {
        "items": [{"nombre": "Leche Gloria", "cantidad": "2", "precio": None}],
        "para": "Pepe",
    }


def test_historial_descarta_errores_de_conexion_previos():
    from ia.servicio import armar_mensajes

    mensajes = armar_mensajes(
        "me escuchas",
        "{}",
        [
            ("operador", "¿cuánto vendí hoy?"),
            ("asistente", "Vendiste S/ 120.00."),
            ("operador", "hola"),
            ("asistente", "No pude conectarme. El Asistente necesita internet; lo demás de la app sigue funcionando."),
        ],
    )
    contenidos = [(m["role"], m["content"]) for m in mensajes[1:]]
    assert contenidos == [
        ("user", "¿cuánto vendí hoy?"),
        ("assistant", "Vendiste S/ 120.00."),
        ("user", "me escuchas"),
    ]
    assert "SÍ tienes conexión" in mensajes[0]["content"]
